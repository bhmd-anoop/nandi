import { IDatabaseAdapter } from '../storage/adapter.js';
import { AuthUser } from '../auth/rbac.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface HookContext<T = any> {
  record: T;
  prevRecord?: T;
  user?: AuthUser;
  db: IDatabaseAdapter;
  abort: (message: string, code?: string, field?: string) => never;
  metadata?: Record<string, any>;
}

export interface LifecycleHooks<T = any> {
  beforeValidate?: (ctx: HookContext<T>) => Promise<void> | void;
  beforeCreate?: (ctx: HookContext<T>) => Promise<void> | void;
  afterCreate?: (ctx: HookContext<T>) => Promise<void> | void;
  beforeUpdate?: (ctx: HookContext<T>) => Promise<void> | void;
  afterUpdate?: (ctx: HookContext<T>) => Promise<void> | void;
  beforeDelete?: (ctx: HookContext<T>) => Promise<void> | void;
  afterDelete?: (ctx: HookContext<T>) => Promise<void> | void;
  beforeSave?: (ctx: HookContext<T>) => Promise<void> | void;
  afterSave?: (ctx: HookContext<T>) => Promise<void> | void;
  onStatusChange?: (ctx: HookContext<T>, oldStatus: string, newStatus: string) => Promise<void> | void;
}

export class HookPipeline {
  private static registry = new Map<string, LifecycleHooks[]>();

  public static register(entityName: string, hooks: LifecycleHooks): void {
    const list = this.registry.get(entityName) || [];
    list.push(hooks);
    this.registry.set(entityName, list);
  }

  public static getHooks(entityName: string): LifecycleHooks[] {
    return this.registry.get(entityName) || [];
  }

  public static clear(): void {
    this.registry.clear();
  }

  public static createContext<T>(
    record: T,
    options: {
      prevRecord?: T;
      user?: AuthUser;
      db: IDatabaseAdapter;
      entityName?: string;
    }
  ): HookContext<T> {
    return {
      record,
      prevRecord: options.prevRecord,
      user: options.user,
      db: options.db,
      metadata: {},
      abort: (message: string, code: string = 'E_BUSINESS_RULE_ABORT', field?: string): never => {
        throw new NandiDiagnosticError({
          category: 'BUSINESS_RULE',
          code,
          message,
          entity: options.entityName,
          field,
          why: `Business logic aborted the operation: ${message}`,
          suggestion: 'Review input data against enterprise business constraints.'
        });
      }
    };
  }

  public static executeSync<T>(
    hookName: keyof LifecycleHooks,
    entityName: string,
    ctx: HookContext<T>,
    extraArg?: any
  ): void {
    const hooksList = this.getHooks(entityName);
    for (const hook of hooksList) {
      const fn = hook[hookName];
      if (typeof fn === 'function') {
        if (hookName === 'onStatusChange') {
          (fn as any)(ctx, ctx.prevRecord ? (ctx.prevRecord as any).status : null, (ctx.record as any).status);
        } else {
          (fn as any)(ctx, extraArg);
        }
      }
    }
  }

  public static async execute<T>(
    hookName: keyof LifecycleHooks,
    entityName: string,
    ctx: HookContext<T>,
    extraArg?: any
  ): Promise<void> {
    const hooksList = this.getHooks(entityName);
    for (const hook of hooksList) {
      const fn = hook[hookName];
      if (typeof fn === 'function') {
        if (hookName === 'onStatusChange') {
          await (fn as any)(ctx, ctx.prevRecord ? (ctx.prevRecord as any).status : null, (ctx.record as any).status);
        } else {
          await (fn as any)(ctx, extraArg);
        }
      }
    }
  }
}
