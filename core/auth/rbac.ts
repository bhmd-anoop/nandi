import { CompiledEntity, EntitySpec, QueryOptions, FilterCondition } from '../schema/types.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface AuthUser {
  id: string;
  role: string;
  roles?: string[];
  email?: string;
  [key: string]: any;
}

export type CrudAction = 'read' | 'create' | 'update' | 'delete';

/**
 * 5-Level RBAC & Anti-IDOR Security Engine
 */
export class RbacEngine {
  /**
   * Helper to check if a user has admin clearance
   */
  public static isAdmin(user?: AuthUser): boolean {
    if (!user) return false;
    if (user.role === 'admin' || user.role === 'System Admin') return true;
    if (user.roles && (user.roles.includes('admin') || user.roles.includes('System Admin'))) return true;
    return false;
  }

  /**
   * Level 2: Verifies entity-level permission for an action (read, create, update, delete)
   */
  public static checkEntityAccess(
    entity: CompiledEntity,
    action: CrudAction,
    user?: AuthUser
  ): void {
    if (this.isAdmin(user)) return;

    const permissions = entity.spec.permissions;
    if (!permissions) {
      if (!user) {
        throw new NandiDiagnosticError({
          category: 'PERMISSION',
          code: 'E_PERMISSION_DENIED',
          message: `Authentication required: Cannot ${action} entity "${entity.spec.entity}"`,
          entity: entity.spec.entity,
          why: `Entity "${entity.spec.entity}" has no public permissions block; anonymous access is denied by default.`,
          suggestion: 'Authenticate with a valid token or define explicit permissions on the entity.'
        });
      }
      return;
    }

    const allowedRoles = permissions[action];
    if (!allowedRoles || allowedRoles.length === 0) return;

    const userRoles = this.getUserRoles(user);
    const hasRole = userRoles.some((r) => allowedRoles.includes(r));

    if (!hasRole) {
      throw new NandiDiagnosticError({
        category: 'PERMISSION',
        code: 'E_PERMISSION_DENIED',
        message: `Permission denied: Cannot ${action} entity "${entity.spec.entity}"`,
        entity: entity.spec.entity,
        why: `Action "${action}" on entity "${entity.spec.entity}" requires one of the following roles: [${allowedRoles.join(', ')}]. Current role: "${user?.role || 'anonymous'}".`,
        suggestion: 'Contact an administrator to grant the required role.'
      });
    }
  }

  /**
   * Level 4 (Anti-Mass Assignment): Strips fields that the user cannot edit
   */
  public static sanitizePayload(
    entity: CompiledEntity,
    payload: Record<string, any>,
    user?: AuthUser
  ): Record<string, any> {
    if (this.isAdmin(user)) return { ...payload };

    const sanitized: Record<string, any> = {};
    const userRoles = this.getUserRoles(user);

    for (const field of entity.spec.fields) {
      if (!(field.key in payload)) continue;

      if (field.editable_by && field.editable_by.length > 0) {
        const canEdit = userRoles.some((r) => field.editable_by!.includes(r));
        if (!canEdit) {
          // Silently drop or reject unauthorized field edit
          continue;
        }
      }
      sanitized[field.key] = payload[field.key];
    }

    // Preserve id and lock version
    if ('id' in payload) sanitized.id = payload.id;
    if ('_lock_version' in payload) sanitized._lock_version = payload._lock_version;

    return sanitized;
  }

  /**
   * Level 4 (Field Visibility): Strips fields the user is not cleared to read
   */
  public static filterVisibleFields<T extends Record<string, any>>(
    entity: CompiledEntity,
    records: T | T[],
    user?: AuthUser
  ): T | T[] {
    if (this.isAdmin(user)) return records;

    const userRoles = this.getUserRoles(user);
    const restrictedFields = entity.spec.fields.filter(
      (f) => f.visible_to && f.visible_to.length > 0
    );

    if (restrictedFields.length === 0) return records;

    const stripRestricted = (rec: Record<string, any>) => {
      const copy = { ...rec };
      for (const field of restrictedFields) {
        const canView = userRoles.some((r) => field.visible_to!.includes(r));
        if (!canView) {
          delete copy[field.key];
        }
      }
      return copy as T;
    };

    if (Array.isArray(records)) {
      return records.map(stripRestricted);
    }
    return stripRestricted(records);
  }

  /**
   * Level 5 (Row-Level Security & Anti-IDOR):
   * Transparently scopes query options to user's rows if RLS is enabled for this entity
   */
  public static applyRowLevelSecurity(
    entity: CompiledEntity,
    queryOptions: QueryOptions,
    user?: AuthUser
  ): QueryOptions {
    if (this.isAdmin(user)) return queryOptions;

    const rls = (entity.spec.settings as any)?.rls as
      | { owner_field?: string; bypass_roles?: string[] }
      | undefined;

    if (!rls || !rls.owner_field) {
      return queryOptions;
    }

    // Check if user's role bypasses RLS
    const bypassRoles = rls.bypass_roles || ['admin'];
    const userRoles = this.getUserRoles(user);
    if (userRoles.some((r) => bypassRoles.includes(r))) {
      return queryOptions;
    }

    if (!user || !user.id) {
      throw new NandiDiagnosticError({
        category: 'PERMISSION',
        code: 'E_AUTH_REQUIRED_FOR_RLS',
        message: `Authentication required to query RLS-scoped entity "${entity.spec.entity}"`,
        entity: entity.spec.entity,
        why: 'Row-Level Security is active on this entity and requires an authenticated user identity.',
        suggestion: 'Log in with valid credentials.'
      });
    }

    const rlsFilter: FilterCondition = {
      field: rls.owner_field,
      operator: 'eq',
      value: user.id
    };

    return {
      ...queryOptions,
      filters: [...(queryOptions.filters || []), rlsFilter]
    };
  }

  /**
   * Level 5: Verifies that a specific record is owned by the current user
   */
  public static verifyRecordOwnership(
    entity: CompiledEntity,
    record: Record<string, any>,
    user?: AuthUser
  ): void {
    if (this.isAdmin(user)) return;

    const rls = (entity.spec.settings as any)?.rls as
      | { owner_field?: string; bypass_roles?: string[] }
      | undefined;

    if (!rls || !rls.owner_field) return;

    const bypassRoles = rls.bypass_roles || ['admin'];
    const userRoles = this.getUserRoles(user);
    if (userRoles.some((r) => bypassRoles.includes(r))) return;

    const recordOwnerId = record[rls.owner_field];
    if (!user || recordOwnerId !== user.id) {
      throw new NandiDiagnosticError({
        category: 'PERMISSION',
        code: 'E_IDOR_VIOLATION',
        message: `Access denied to ${entity.spec.entity} record "${record.id}"`,
        entity: entity.spec.entity,
        why: `Row-level security prevented access. Record belongs to user "${recordOwnerId}", but caller is "${user?.id || 'anonymous'}".`,
        suggestion: 'You do not have permission to view or mutate this record.'
      });
    }
  }

  private static getUserRoles(user?: AuthUser): string[] {
    if (!user) return ['anonymous'];
    const roles = new Set<string>();
    if (user.role) roles.add(user.role);
    if (Array.isArray(user.roles)) {
      user.roles.forEach((r) => roles.add(r));
    }
    return Array.from(roles);
  }
}
