import { CompiledEntity, EntitySpec } from '../schema/types.js';
import { compileEntity } from '../schema/compiler.js';
import { IDatabaseAdapter } from '../storage/adapter.js';
import { Repository } from '../repository/base.js';

/**
 * Central runtime registry for all active Nandi entities, repositories, and schemas.
 * Enables case-insensitive, alias-aware dynamic routing for REST and RPC endpoints.
 */
export class EntityRegistry {
  private entities = new Map<string, CompiledEntity>();
  private repositories = new Map<string, Repository>();
  private aliasMap = new Map<string, string>(); // lowercase alias -> canonical entity name

  constructor(
    public adapter: IDatabaseAdapter,
    public tenantNamespace?: string
  ) {}

  public get db(): IDatabaseAdapter {
    return this.adapter;
  }

  public setAdapter(newAdapter: IDatabaseAdapter): void {
    this.adapter = newAdapter;
    for (const repo of this.repositories.values()) {
      repo.adapter = newAdapter;
    }
  }

  public register(specOrCompiled: EntitySpec | CompiledEntity, customRepo?: Repository): Repository {
    let compiled: CompiledEntity;
    if ('validator' in specOrCompiled) {
      compiled = specOrCompiled;
    } else {
      compiled = compileEntity(specOrCompiled);
    }

    const canonicalName = compiled.spec.entity;
    this.entities.set(canonicalName, compiled);

    // Auto-sync table in database
    this.adapter.syncTable(compiled);

    const repo = customRepo || new Repository(compiled, this.adapter, undefined, this.tenantNamespace);
    this.repositories.set(canonicalName, repo);

    // Register lookup aliases: lowercase name, plural, and table name
    const lowerName = canonicalName.toLowerCase();
    this.aliasMap.set(lowerName, canonicalName);
    this.aliasMap.set(`${lowerName}s`, canonicalName);
    if (compiled.tableName) {
      this.aliasMap.set(compiled.tableName.toLowerCase(), canonicalName);
    }

    return repo;
  }

  public getRepository(nameOrAlias: string): Repository | undefined {
    const canonical = this.resolveCanonicalName(nameOrAlias);
    if (!canonical) return undefined;
    return this.repositories.get(canonical);
  }

  public getEntity(nameOrAlias: string): CompiledEntity | undefined {
    const canonical = this.resolveCanonicalName(nameOrAlias);
    if (!canonical) return undefined;
    return this.entities.get(canonical);
  }

  public getAllEntities(): CompiledEntity[] {
    return Array.from(this.entities.values());
  }

  public getAllRepositories(): Map<string, Repository> {
    return new Map(this.repositories);
  }

  private resolveCanonicalName(nameOrAlias: string): string | undefined {
    if (this.entities.has(nameOrAlias)) return nameOrAlias;
    return this.aliasMap.get(nameOrAlias.toLowerCase());
  }
}
