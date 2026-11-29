import type { IDatabaseAdapter } from '../storage/adapter.js';
import { createDatabaseAdapter } from '../storage/factory.js';
import { MigrationLockEngine } from '../storage/migration-lock.js';
import { EntityRegistry } from '../registry/entity.js';
import { AuditTracker } from '../audit/tracker.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';
import type { TenantContext } from './types.js';
import type { TenancyEngine } from './engine.js';

const SAFE_TENANT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export interface TenantDbResources {
  tenantId: string;
  dbUrl: string;
  adapter: IDatabaseAdapter;
  registry: EntityRegistry;
  auditTracker: AuditTracker;
  lastUsedAt: number;
}

/**
 * Manages isolated per-tenant database adapters, EntityRegistry instances,
 * and AuditTracker instances when tenancy.mode === 'db_isolated'.
 */
export class TenantDatabaseManager {
  private pools = new Map<string, TenantDbResources>();
  private pending = new Map<string, Promise<TenantDbResources>>();

  constructor(
    private tenancy: TenancyEngine,
    private maxPools: number = tenancy.maxPools || 50
  ) {}

  public async getTenantResources(
    tenant: TenantContext,
    baseRegistry: EntityRegistry
  ): Promise<TenantDbResources> {
    if (!SAFE_TENANT_ID_RE.test(tenant.tenantId)) {
      throw new NandiDiagnosticError({
        category: 'VALIDATION',
        code: 'E_INVALID_TENANT_ID',
        message: `Invalid tenant ID "${tenant.tenantId}"`,
        why: 'Tenant IDs must be 1-64 characters containing only letters, numbers, underscores, or hyphens.'
      });
    }

    const existing = this.pools.get(tenant.tenantId);
    if (existing) {
      existing.lastUsedAt = Date.now();
      return existing;
    }

    const inflight = this.pending.get(tenant.tenantId);
    if (inflight) {
      return inflight;
    }

    const initPromise = this.initializeTenant(tenant, baseRegistry).finally(() => {
      this.pending.delete(tenant.tenantId);
    });
    this.pending.set(tenant.tenantId, initPromise);
    return initPromise;
  }

  private async initializeTenant(
    tenant: TenantContext,
    baseRegistry: EntityRegistry
  ): Promise<TenantDbResources> {
    const dbUrl = tenant.dbUrl || this.tenancy.resolveDbUrl(tenant.tenantId);
    if (!dbUrl) {
      throw new NandiDiagnosticError({
        category: 'CONFIG',
        code: 'E_TENANT_DB_NOT_CONFIGURED',
        message: `No database URL configured for tenant "${tenant.tenantId}"`,
        why: 'Tenancy mode is set to "db_isolated", but this tenant has no registered dbUrl and no dbUrlTemplate is configured.',
        suggestion: 'Register the tenant with a dbUrl via tenancy.registerTenant({ id, name, dbUrl }) or POST /api/v1/system/tenants.'
      });
    }

    if (this.pools.size >= this.maxPools) {
      await this.evictLeastRecentlyUsed();
    }

    const adapter = await createDatabaseAdapter(dbUrl);
    const tenantRegistry = new EntityRegistry(adapter, tenant.tenantId);

    const workerId = `tenant_${tenant.tenantId}_${process.pid}`;
    await MigrationLockEngine.acquire(adapter, 15000, workerId);
    try {
      for (const compiled of baseRegistry.getAllEntities()) {
        tenantRegistry.register(compiled);
      }
    } finally {
      await MigrationLockEngine.release(adapter, workerId);
    }

    const auditTracker = new AuditTracker(adapter);
    await auditTracker.ensureTable();

    const resources: TenantDbResources = {
      tenantId: tenant.tenantId,
      dbUrl,
      adapter,
      registry: tenantRegistry,
      auditTracker,
      lastUsedAt: Date.now()
    };

    this.pools.set(tenant.tenantId, resources);
    return resources;
  }

  private async evictLeastRecentlyUsed(): Promise<void> {
    let oldestKey: string | undefined;
    let oldestTime = Infinity;
    for (const [key, res] of this.pools.entries()) {
      if (res.lastUsedAt < oldestTime) {
        oldestTime = res.lastUsedAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      await this.closeTenant(oldestKey);
    }
  }

  public async closeTenant(tenantId: string): Promise<void> {
    const res = this.pools.get(tenantId);
    if (!res) return;
    this.pools.delete(tenantId);
    try {
      await res.adapter.close?.();
    } catch {
      // Ignore close errors during eviction
    }
  }

  public async closeAll(): Promise<void> {
    const ids = Array.from(this.pools.keys());
    for (const id of ids) {
      await this.closeTenant(id);
    }
  }

  public getActiveTenantIds(): string[] {
    return Array.from(this.pools.keys());
  }
}
