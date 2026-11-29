import type { IncomingMessage } from 'node:http';
import type { CompiledEntity, QueryOptions } from '../schema/types.js';
import type { TenantContext, TenantConfig, TenancyMode, TenancyEngineOptions } from './types.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

const SAFE_TENANT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export class TenancyEngine {
  private tenants = new Map<string, TenantConfig>();
  public readonly mode: TenancyMode;
  public readonly dbUrlTemplate?: string;
  public readonly maxPools: number;

  constructor(initialTenantsOrOptions?: TenantConfig[] | TenancyEngineOptions) {
    if (Array.isArray(initialTenantsOrOptions)) {
      this.mode = 'row_isolated';
      this.maxPools = 50;
      for (const t of initialTenantsOrOptions) {
        this.tenants.set(t.id, t);
      }
    } else {
      const opts = initialTenantsOrOptions || {};
      this.mode = opts.mode || 'row_isolated';
      this.dbUrlTemplate = opts.dbUrlTemplate;
      this.maxPools = opts.maxPools ?? 50;
      if (opts.tenants) {
        for (const t of opts.tenants) {
          this.tenants.set(t.id, t);
        }
      }
    }
  }

  registerTenant(config: TenantConfig): void {
    if (!SAFE_TENANT_ID_RE.test(config.id)) {
      throw new NandiDiagnosticError({
        category: 'VALIDATION',
        code: 'E_INVALID_TENANT_ID',
        message: `Invalid tenant ID "${config.id}"`,
        why: 'Tenant IDs must be 1-64 characters containing only letters, numbers, underscores, or hyphens.',
        suggestion: 'Use a safe slug like "school_alpha" or "campus-01".'
      });
    }
    this.tenants.set(config.id, config);
  }

  getTenant(id: string): TenantConfig | undefined {
    return this.tenants.get(id);
  }

  listTenants(): TenantConfig[] {
    return Array.from(this.tenants.values());
  }

  resolveDbUrl(tenantId: string): string | undefined {
    const registered = this.tenants.get(tenantId);
    if (registered?.dbUrl) return registered.dbUrl;
    if (this.dbUrlTemplate && SAFE_TENANT_ID_RE.test(tenantId)) {
      return this.dbUrlTemplate.replace(/\{tenantId\}/g, tenantId);
    }
    return undefined;
  }

  private buildContext(id: string, registered?: TenantConfig): TenantContext {
    return {
      tenantId: id,
      name: registered?.name || id,
      dbUrl: registered?.dbUrl || (this.mode === 'db_isolated' ? this.resolveDbUrl(id) : undefined),
      locale: registered?.locale,
      currency: registered?.currency,
      timezone: registered?.timezone
    };
  }

  resolveTenant(req: IncomingMessage, jwtPayload?: any): TenantContext | undefined {
    const isAdmin =
      jwtPayload?.role === 'admin' ||
      jwtPayload?.role === 'System Admin' ||
      (Array.isArray(jwtPayload?.roles) &&
        (jwtPayload.roles.includes('admin') || jwtPayload.roles.includes('System Admin')));

    // 1. Authenticated JWT tenant claim is authoritative for non-admin callers
    if (jwtPayload && (jwtPayload.tenant_id || jwtPayload.tid) && !isAdmin) {
      const id = String(jwtPayload.tenant_id || jwtPayload.tid);
      return this.buildContext(id, this.tenants.get(id));
    }

    // 2. Header Resolution: X-Tenant-ID (for admins or unauthenticated/pre-auth routing)
    const headerTenant = req.headers['x-tenant-id'];
    if (typeof headerTenant === 'string' && headerTenant.trim()) {
      const id = headerTenant.trim();
      return this.buildContext(id, this.tenants.get(id));
    }

    // 3. JWT Resolution for admins when no override header was sent
    if (jwtPayload && (jwtPayload.tenant_id || jwtPayload.tid)) {
      const id = String(jwtPayload.tenant_id || jwtPayload.tid);
      return this.buildContext(id, this.tenants.get(id));
    }

    // 4. Subdomain Resolution: e.g. apollo.app.example.com
    const host = req.headers['host'];
    if (host) {
      const hostname = host.split(':')[0]; // strip port
      const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
      if (!isIp && hostname !== 'localhost') {
        const parts = hostname.split('.');
        if (parts.length >= 3) {
          const subdomain = parts[0].toLowerCase();
          if (subdomain !== 'www' && subdomain !== 'api') {
            const registered = Array.from(this.tenants.values()).find(
              t => t.id === subdomain || t.domain === hostname
            );
            return this.buildContext(registered?.id || subdomain, registered);
          }
        }
      }
    }

    return undefined;
  }

  hasTenantField(entity: CompiledEntity): boolean {
    if (this.mode === 'db_isolated') return false;
    const isMultiTenant = (entity.spec.settings as any)?.multi_tenant === true;
    const hasField = entity.spec.fields.some(f => f.key === 'tenant_id');
    return isMultiTenant || hasField;
  }

  applyTenantFilter(entity: CompiledEntity, options: QueryOptions, tenant?: TenantContext): QueryOptions {
    if (!tenant || !this.hasTenantField(entity)) {
      return options;
    }

    const cloned: QueryOptions = {
      ...options,
      filters: [...(options.filters || [])]
    };

    // Remove any user-supplied tenant_id filter to prevent circumvention
    cloned.filters = (cloned.filters || []).filter(f => f.field !== 'tenant_id');

    // Inject strict tenant_id equality check
    cloned.filters.push({
      field: 'tenant_id',
      operator: 'eq',
      value: tenant.tenantId
    });

    return cloned;
  }

  injectTenantId(entity: CompiledEntity, payload: any, tenant?: TenantContext): any {
    const hasExplicitField = entity.spec.fields.some(f => f.key === 'tenant_id');
    if (!tenant || (!this.hasTenantField(entity) && !hasExplicitField)) {
      return payload;
    }

    const modified = { ...payload };
    modified.tenant_id = tenant.tenantId;
    return modified;
  }

  verifyTenantIsolation(entity: CompiledEntity, record: any, tenant?: TenantContext): void {
    if (!tenant || !this.hasTenantField(entity) || !record) {
      return;
    }

    if (record.tenant_id && record.tenant_id !== tenant.tenantId) {
      throw new NandiDiagnosticError({
        code: 'E_TENANT_ISOLATION_VIOLATION',
        category: 'PERMISSION',
        message: `Tenant "${tenant.tenantId}" is not authorized to access record belonging to tenant "${record.tenant_id}"`,
        why: 'Cross-tenant data access is strictly forbidden by row-level isolation rules.',
        suggestion: 'Verify that the X-Tenant-ID header or auth token matches the organization owning this record.'
      });
    }
  }
}
