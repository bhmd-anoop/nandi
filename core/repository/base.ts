import { CompiledEntity, QueryOptions } from '../schema/types.js';
import { IDatabaseAdapter, BulkSaveOptions, BulkSaveResult } from '../storage/adapter.js';
import { SQLiteAdapter } from '../storage/sqlite.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';
import { applyComputedFields } from '../schema/formula.js';
import { HookPipeline } from '../logic/hooks.js';
import { DeclarativeLogicEngine } from '../logic/declarative.js';
import { AuthUser } from '../auth/rbac.js';
import { getCache } from '../cache/index.js';

export class Repository<T = any> {
  private versionMap?: Map<string, CompiledEntity>;
  private tenantNamespace?: string;

  constructor(
    public entity: CompiledEntity,
    public adapter: IDatabaseAdapter,
    versionMap?: Map<string, CompiledEntity>,
    tenantNamespace?: string
  ) {
    this.versionMap = versionMap;
    this.tenantNamespace = tenantNamespace;
  }

  private getCachePrefix(): string {
    const entityName = this.entity.spec.entity;
    return this.tenantNamespace ? `tenant:${this.tenantNamespace}:entity:${entityName}` : `entity:${entityName}`;
  }

  private invalidateCache(): void {
    const cache = getCache();
    const prefix = `${this.getCachePrefix()}:*`;
    if ('delPatternSync' in cache) {
      (cache as any).delPatternSync(prefix);
    } else {
      cache.delPattern(prefix).catch(() => {});
    }
  }

  /**
   * Instantly shift to any version of this entity schema/form at runtime
   * e.g. repo.version('1.0.0').findMany(...) or repo.version('2.0.0').save(...)
   */
  public version(targetVersion: string): Repository<T> {
    if (!this.versionMap || !this.versionMap.has(targetVersion)) {
      const available = this.versionMap ? Array.from(this.versionMap.keys()) : [this.entity.spec.version || '1.0.0'];
      throw new NandiDiagnosticError({
        category: 'SCHEMA',
        message: `Version "${targetVersion}" not found for entity "${this.entity.spec.entity}"`,
        entity: this.entity.spec.entity,
        why: `The entity "${this.entity.spec.entity}" does not have a compiled schema version "${targetVersion}".`,
        suggestion: `Shift to one of the available versions: [${available.join(', ')}]`,
        validOptions: available
      });
    }

    const shiftedEntity = this.versionMap.get(targetVersion)!;
    return new Repository<T>(shiftedEntity, this.adapter, this.versionMap, this.tenantNamespace);
  }

  /**
   * Save a single record, an array of records, or an AsyncIterable stream of records
   */
  public async save(
    input: T | T[] | AsyncIterable<T>,
    options?: BulkSaveOptions & { user?: AuthUser }
  ): Promise<BulkSaveResult> {
    const entityName = this.entity.spec.entity;
    const hasComputed = this.entity.spec.fields.some((f) => f.compute);

    const processItem = async (rawItem: any): Promise<any> => {
      let item = { ...rawItem };

      if (this.entity.spec.docstatus_enabled) {
        let existing: any = null;
        if (item.id) {
          existing = this.findById(item.id);
        }
        // Always force Draft (0) on new records, and preserve existing docstatus on save()
        item.docstatus = existing ? (existing.docstatus ?? 0) : 0;

        if (existing && existing.docstatus === 1) {
          const changedKeys = Object.keys(item).filter(
            k => k !== 'id' && k !== '_lock_version' && k !== 'updated_at' && k !== 'docstatus'
          );
          const disallowed = changedKeys.filter(k => !this.entity.allowOnSubmitKeys.has(k) && item[k] !== existing[k]);
          if (disallowed.length > 0) {
            throw new NandiDiagnosticError({
              code: 'E_DOCUMENT_ALREADY_SUBMITTED',
              category: 'BUSINESS_RULE',
              message: `Cannot edit submitted document "${item.id}" (${this.entity.spec.entity})`,
              entity: this.entity.spec.entity,
              why: `Document is already submitted. Only allow-on-submit fields can be modified.`,
              suggestion: 'Cancel this document first, then create an amendment.'
            });
          }
        }
      }

      // Layer 1: Declarative conditional requirements (required_if)
      DeclarativeLogicEngine.validateConditionalRules(this.entity, item);

      // Layer 2: Lifecycle beforeValidate hooks
      const ctx = HookPipeline.createContext(item, {
        db: this.adapter,
        entityName,
        user: options?.user
      });
      await HookPipeline.execute('beforeValidate', entityName, ctx);

      // Recompute formula fields
      if (hasComputed) {
        item = applyComputedFields(this.entity.spec.fields, item);
      }

      // Strip virtual fields from SQL persist payload so DB columns aren't expected
      const persistItem = { ...item };
      for (const field of this.entity.spec.fields) {
        if (field.virtual) {
          delete persistItem[field.key];
        }
      }

      // Lifecycle beforeCreate & beforeSave hooks
      await HookPipeline.execute('beforeCreate', entityName, ctx);
      await HookPipeline.execute('beforeSave', entityName, ctx);

      return persistItem;
    };

    let processedInput: any;
    const preErrors: { index: number; error: string; code?: string }[] = [];

    if (Array.isArray(input)) {
      processedInput = [];
      for (let idx = 0; idx < input.length; idx++) {
        try {
          processedInput.push(await processItem(input[idx]));
        } catch (err: any) {
          if (options?.mode === 'collect-errors') {
            preErrors.push({
              index: idx,
              code: err.code || 'E_VALIDATION_ERROR',
              error: err.code ? `[${err.code}] ${err.message}` : err.message
            });
          } else {
            throw err;
          }
        }
      }
    } else if (input && typeof (input as any)[Symbol.asyncIterator] === 'function') {
      const self = this;
      async function* wrapAsync(stream: AsyncIterable<T>) {
        for await (const item of stream) {
          yield (await processItem(item)) as T;
        }
      }
      processedInput = wrapAsync(input as AsyncIterable<T>);
    } else {
      processedInput = await processItem(input);
    }

    const result = await this.adapter.bulkSave(this.entity, processedInput, options);
    if (preErrors.length > 0) {
      result.errors.push(...preErrors);
      result.errors.sort((a, b) => a.index - b.index);
    }

    // Lifecycle afterCreate & afterSave hooks for single record save
    if (!Array.isArray(input) && !(input && typeof (input as any)[Symbol.asyncIterator] === 'function')) {
      const ctx = HookPipeline.createContext(processedInput, {
        db: this.adapter,
        entityName,
        user: options?.user
      });
      await HookPipeline.execute('afterCreate', entityName, ctx);
      await HookPipeline.execute('afterSave', entityName, ctx);
    }

    this.invalidateCache();
    return result;
  }

  /**
   * Query records with keyset seek pagination, filtering, and whitelisting
   */
  public findMany(options?: QueryOptions): T[] {
    const rows = this.adapter.findMany(this.entity, options);
    const hasComputed = this.entity.spec.fields.some((f) => f.compute);
    if (!hasComputed) return rows;
    return rows.map((r) => applyComputedFields(this.entity.spec.fields, r)) as T[];
  }

  /**
   * Find a single record by primary key (id)
   */
  public findById(id: string, options?: { includeDeleted?: boolean }): T | null {
    const cacheKey = `${this.getCachePrefix()}:id:${id}`;
    const cache = getCache();

    if (!options?.includeDeleted && 'getSync' in cache) {
      const cached = (cache as any).getSync(cacheKey);
      if (cached !== null) {
        return cached as T;
      }
    }

    const rows = this.adapter.findMany(this.entity, {
      filters: [{ field: 'id', operator: 'eq', value: id }],
      limit: 1,
      includeDeleted: options?.includeDeleted
    });

    let item = (rows.length > 0 ? rows[0] : null) as T | null;
    if (item && this.entity.spec.fields.some((f) => f.compute)) {
      item = applyComputedFields(this.entity.spec.fields, item) as T;
    }

    if (item && !options?.includeDeleted && 'setSync' in cache) {
      (cache as any).setSync(cacheKey, item);
    }

    return item;
  }

  /**
   * Update a record with optional optimistic locking verification
   * Throws NandiDiagnosticError with E_CONCURRENCY_CONFLICT if expectedVersion does not match
   */
  public update(id: string, updates: Partial<T>, options?: { expectedVersion?: number; user?: AuthUser }): T {
    const entityName = this.entity.spec.entity;
    const current = this.findById(id);
    if (!current) {
      throw new Error(`Record "${id}" not found before update`);
    }

    let payload: Partial<T> = { ...updates };
    const merged = { ...current, ...updates };

    // Enforce docstatus immutability semantics if enabled
    if (this.entity.spec.docstatus_enabled) {
      const currentDocstatus = Number((current as any).docstatus ?? 0);
      if (currentDocstatus === 1) { // Submitted
        const changedKeys = Object.keys(updates).filter(
          (k) => k !== 'id' && k !== '_lock_version' && k !== 'updated_at' && k !== 'docstatus'
        );
        const disallowed = changedKeys.filter((k) => !this.entity.allowOnSubmitKeys.has(k));
        if (disallowed.length > 0) {
          throw new NandiDiagnosticError({
            code: 'E_DOCUMENT_ALREADY_SUBMITTED',
            category: 'BUSINESS_RULE',
            message: `Cannot edit submitted document "${id}" (${this.entity.spec.entity})`,
            entity: this.entity.spec.entity,
            why: `Document is submitted (docstatus=1). Only allow-on-submit fields [${Array.from(this.entity.allowOnSubmitKeys).join(', ')}] can be edited. Attempted: [${disallowed.join(', ')}].`,
            suggestion: 'Cancel this document first, then create an amendment.'
          });
        }
      } else if (currentDocstatus === 2 && (updates as any).docstatus !== 0) { // Cancelled
        throw new NandiDiagnosticError({
          code: 'E_DOCUMENT_CANCELLED',
          category: 'BUSINESS_RULE',
          message: `Cannot edit cancelled document "${id}" (${this.entity.spec.entity})`,
          entity: this.entity.spec.entity,
          why: 'Cancelled documents are permanently frozen for regulatory audit compliance.',
          suggestion: 'Create an amended document or a new draft.'
        });
      }
    }

    // Layer 1: Declarative conditional requirements (required_if)
    DeclarativeLogicEngine.validateConditionalRules(this.entity, merged);

    // Layer 2: Lifecycle beforeUpdate & beforeSave hooks
    const ctx = HookPipeline.createContext(merged, {
      prevRecord: current,
      db: this.adapter,
      entityName,
      user: options?.user
    });
    HookPipeline.executeSync('beforeUpdate', entityName, ctx);
    HookPipeline.executeSync('beforeSave', entityName, ctx);

    // Lifecycle onStatusChange hook
    if (
      (current as any).status !== undefined &&
      (updates as any).status !== undefined &&
      (current as any).status !== (updates as any).status
    ) {
      HookPipeline.executeSync('onStatusChange', entityName, ctx);
    }

    // Sync any field modifications made by lifecycle hooks on ctx.record into update payload
    for (const f of this.entity.spec.fields) {
      if ((ctx.record as any)[f.key] !== (current as any)[f.key]) {
        (payload as any)[f.key] = (ctx.record as any)[f.key];
      }
    }

    const hasComputed = this.entity.spec.fields.some((f) => f.compute);
    if (hasComputed) {
      const recomputed = applyComputedFields(this.entity.spec.fields, ctx.record);
      for (const f of this.entity.spec.fields) {
        if (f.compute && recomputed[f.key] !== undefined) {
          (payload as any)[f.key] = recomputed[f.key];
        }
      }
    }

    const sqlite = this.adapter as SQLiteAdapter;
    if (typeof sqlite.updateWithLock === 'function') {
      const targetVersion = options?.expectedVersion !== undefined
        ? options.expectedVersion
        : ((current as any)._lock_version ?? 1);

      const success = sqlite.updateWithLock(this.entity, id, payload, targetVersion);
      if (!success && options?.expectedVersion !== undefined) {
        throw new NandiDiagnosticError({
          code: 'E_CONCURRENCY_CONFLICT',
          category: 'CONCURRENCY_CONFLICT',
          message: `Concurrency conflict on ${this.entity.spec.entity} "${id}"`,
          entity: this.entity.spec.entity,
          why: `The record was modified by another user or background process (expected _lock_version: ${options.expectedVersion}).`,
          suggestion: 'Reload the latest record state before reapplying your update.'
        });
      }
    }

    const updated = this.findById(id);
    if (!updated) {
      throw new Error(`Record "${id}" not found after update`);
    }

    // Lifecycle afterUpdate & afterSave hooks
    const afterCtx = HookPipeline.createContext(updated, {
      prevRecord: current,
      db: this.adapter,
      entityName,
      user: options?.user
    });
    HookPipeline.executeSync('afterUpdate', entityName, afterCtx);
    HookPipeline.executeSync('afterSave', entityName, afterCtx);

    this.invalidateCache();
    return updated;
  }

  /**
   * Delete a record by ID.
   * By default, performs a soft-delete (setting deleted_at and deleted_by).
   * If options.force is true, performs a permanent hard-delete (Purge).
   */
  public delete(id: string, options?: { force?: boolean; userId?: string; user?: AuthUser }): boolean {
    const entityName = this.entity.spec.entity;
    const current = this.findById(id, { includeDeleted: true });

    if (this.entity.spec.docstatus_enabled && current && (current as any).docstatus === 1) {
      throw new NandiDiagnosticError({
        code: 'E_CANNOT_DELETE_SUBMITTED_DOC',
        category: 'BUSINESS_RULE',
        message: `Cannot delete submitted document "${id}" (${this.entity.spec.entity})`,
        entity: this.entity.spec.entity,
        why: 'Submitted business documents cannot be deleted. They must be cancelled to preserve regulatory audit trails.',
        suggestion: 'Cancel this document instead of deleting it.'
      });
    }

    if (current) {
      const ctx = HookPipeline.createContext(current, {
        db: this.adapter,
        entityName,
        user: options?.user
      });
      HookPipeline.executeSync('beforeDelete', entityName, ctx);
    }

    const success = options?.force
      ? this.adapter.hardDelete(this.entity, id)
      : this.adapter.softDelete(this.entity, id, options?.userId);

    if (current && success) {
      const ctx = HookPipeline.createContext(current, {
        db: this.adapter,
        entityName,
        user: options?.user
      });
      HookPipeline.executeSync('afterDelete', entityName, ctx);
    }

    if (success) {
      this.invalidateCache();
    }

    return success;
  }

  /**
   * Submit a draft document (docstatus: 0 -> 1)
   */
  public submit(id: string, options?: { expectedVersion?: number; user?: AuthUser }): T {
    const current: any = this.findById(id);
    if (!current) throw new Error(`Record "${id}" not found`);
    if (!this.entity.spec.docstatus_enabled) {
      throw new Error(`Entity "${this.entity.spec.entity}" does not have docstatus_enabled`);
    }
    if (current.docstatus === 1) {
      throw new NandiDiagnosticError({
        code: 'E_ALREADY_SUBMITTED',
        category: 'BUSINESS_RULE',
        message: `Document "${id}" is already submitted`,
        entity: this.entity.spec.entity,
        why: 'A document can only be submitted once from draft status.'
      });
    }
    if (current.docstatus === 2) {
      throw new NandiDiagnosticError({
        code: 'E_DOCUMENT_CANCELLED',
        category: 'BUSINESS_RULE',
        message: `Cannot submit cancelled document "${id}"`,
        entity: this.entity.spec.entity,
        why: 'Cancelled documents cannot be re-submitted directly. An amendment must be created.'
      });
    }

    return this.update(id, { docstatus: 1 } as any, options);
  }

  /**
   * Cancel a submitted document (docstatus: 1 -> 2)
   */
  public cancel(id: string, options?: { expectedVersion?: number; user?: AuthUser }): T {
    const current: any = this.findById(id);
    if (!current) throw new Error(`Record "${id}" not found`);
    if (!this.entity.spec.docstatus_enabled) {
      throw new Error(`Entity "${this.entity.spec.entity}" does not have docstatus_enabled`);
    }
    if (current.docstatus !== 1) {
      throw new NandiDiagnosticError({
        code: 'E_DOCUMENT_NOT_SUBMITTED',
        category: 'BUSINESS_RULE',
        message: `Cannot cancel document "${id}" because it is not in submitted state (current docstatus: ${current.docstatus})`,
        entity: this.entity.spec.entity,
        why: 'Only submitted documents can be cancelled.'
      });
    }

    return this.update(id, { docstatus: 2 } as any, options);
  }

  /**
   * Amend a cancelled document: generates a new draft with amended_from pointing to original
   */
  public async amend(
    id: string,
    options?: { user?: AuthUser; overrides?: Record<string, any> } | Record<string, any>
  ): Promise<T> {
    const current: any = this.findById(id);
    if (!current) throw new Error(`Record "${id}" not found`);
    if (!this.entity.spec.docstatus_enabled) {
      throw new Error(`Entity "${this.entity.spec.entity}" does not have docstatus_enabled`);
    }
    if (current.docstatus !== 2) {
      throw new NandiDiagnosticError({
        code: 'E_CANNOT_AMEND_UNCANCELLED_DOC',
        category: 'BUSINESS_RULE',
        message: `Cannot amend document "${id}" because it is not cancelled (docstatus: ${current.docstatus})`,
        entity: this.entity.spec.entity,
        why: 'Only cancelled documents can be amended.',
        suggestion: 'Cancel the submitted document first, then invoke amend.'
      });
    }

    const opts = options && ('user' in options || 'overrides' in options) ? (options as any) : { overrides: options };
    const overrides = (opts?.overrides || {}) as Record<string, any>;

    const draft = { ...current };
    delete draft.id;
    delete draft.created_at;
    delete draft.updated_at;
    delete draft._lock_version;
    draft.docstatus = 0;
    draft.amended_from = id;

    // Apply any explicit overrides
    for (const [k, v] of Object.entries(overrides)) {
      draft[k] = v;
    }

    // Auto-suffix unique string fields to prevent UNIQUE constraint collisions on amendment
    // (e.g. DOC-0001 -> DOC-0001-1, or appending -1) unless overridden
    for (const field of this.entity.spec.fields) {
      if (field.unique && draft[field.key] && !overrides[field.key]) {
        if (typeof draft[field.key] === 'string') {
          const match = draft[field.key].match(/^(.*?)-(\d+)$/);
          if (match) {
            const nextNum = parseInt(match[2], 10) + 1;
            draft[field.key] = `${match[1]}-${nextNum}`;
          } else {
            draft[field.key] = `${draft[field.key]}-1`;
          }
        }
      }
    }

    const result = await this.save(draft, { user: opts?.user });
    const newId = draft.id || (result as any).id || (draft as any).id;
    return (newId ? this.findById(newId) : draft) as T;
  }

  /**
   * Restore a soft-deleted record from the Recycle Bin
   */
  public restore(id: string): boolean {
    return this.adapter.restore(this.entity, id);
  }

  /**
   * Permanently purge a record from the database (Hard Delete)
   */
  public hardDelete(id: string): boolean {
    return this.adapter.hardDelete(this.entity, id);
  }

  /**
   * Stream records in bounded chunks (AsyncIterable<T[]>)
   */
  public stream(options?: Omit<QueryOptions, 'offset'> & { chunkSize?: number }): AsyncIterable<T[]> {
    return this.adapter.stream(this.entity, options);
  }

  public getCompiledEntity(): CompiledEntity {
    return this.entity;
  }

  public getAvailableVersions(): string[] {
    return this.versionMap ? Array.from(this.versionMap.keys()) : [this.entity.spec.version || '1.0.0'];
  }
}
