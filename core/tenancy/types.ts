export type TenancyMode = 'row_isolated' | 'db_isolated';

export interface TenantConfig {
  id: string;
  name: string;
  dbUrl?: string;
  domain?: string;
  locale?: string;
  currency?: string;
  timezone?: string;
}

export interface TenantContext {
  tenantId: string;
  name?: string;
  dbUrl?: string;
  locale?: string;
  currency?: string;
  timezone?: string;
}

export interface TenancyEngineOptions {
  tenants?: TenantConfig[];
  mode?: TenancyMode;
  dbUrlTemplate?: string;
  maxPools?: number;
}

export type TenantResolutionStrategy = 'header' | 'jwt' | 'subdomain';
