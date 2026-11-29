import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface NandiConfig {
  app: {
    name: string;
    port: number;
    env: 'development' | 'staging' | 'production';
    mode: 'api' | 'fullstack';
  };
  database: {
    url: string;
  };
  modules: {
    enabled: string[];
  };
  auth: {
    provider: string;
    allow_registration: boolean;
    session_timeout: string;
    enable_2fa: boolean;
  };
  storage: {
    driver: string;
    upload_dir: string;
    max_size: string;
  };
  jobs: {
    driver: string;
  };
  cache: {
    driver: string;
  };
  tenancy: {
    enabled: boolean;
    mode: 'row_isolated' | 'db_isolated';
  };
  i18n: {
    default_locale: string;
    supported: string[];
    default_currency: string;
    default_timezone: string;
  };
  security: {
    max_query_limit: number;
    max_filter_count: number;
    max_relation_depth: number;
  };
  sms?: {
    provider: 'mock' | 'msg91' | 'twilio' | 'fast2sms';
    auth_key?: string;
    sender_id?: string;
    template_id?: string;
    account_sid?: string;
    auth_token?: string;
    from_number?: string;
  };
}

export const nandiConfigSchema = z.object({
  app: z.object({
    name: z.string().min(1),
    port: z.number().int().min(1).max(65535),
    env: z.enum(['development', 'staging', 'production']),
    mode: z.enum(['api', 'fullstack'])
  }),
  database: z.object({
    url: z.string().min(1)
  }),
  modules: z.object({
    enabled: z.array(z.string())
  }),
  auth: z.object({
    provider: z.string(),
    allow_registration: z.boolean(),
    session_timeout: z.string(),
    enable_2fa: z.boolean()
  }),
  storage: z.object({
    driver: z.string(),
    upload_dir: z.string(),
    max_size: z.string()
  }),
  jobs: z.object({
    driver: z.string()
  }),
  cache: z.object({
    driver: z.string()
  }),
  tenancy: z.object({
    enabled: z.boolean(),
    mode: z.enum(['row_isolated', 'db_isolated'])
  }),
  i18n: z.object({
    default_locale: z.string(),
    supported: z.array(z.string()),
    default_currency: z.string(),
    default_timezone: z.string()
  }),
  security: z.object({
    max_query_limit: z.number().int().min(1).max(10000),
    max_filter_count: z.number().int().min(1).max(100),
    max_relation_depth: z.number().int().min(1).max(10)
  }),
  sms: z.object({
    provider: z.enum(['mock', 'msg91', 'twilio', 'fast2sms']).default('mock'),
    auth_key: z.string().optional(),
    sender_id: z.string().optional(),
    template_id: z.string().optional(),
    account_sid: z.string().optional(),
    auth_token: z.string().optional(),
    from_number: z.string().optional()
  }).optional().default({ provider: 'mock', sender_id: 'NANDI' })
});

export const DEFAULTS: NandiConfig = {
  app: {
    name: 'Nandi App',
    port: 8080,
    env: 'development',
    mode: 'fullstack'
  },
  database: {
    url: 'sqlite://./data/nandi.db'
  },
  modules: {
    enabled: ['*']
  },
  auth: {
    provider: 'builtin',
    allow_registration: false,
    session_timeout: '24h',
    enable_2fa: false
  },
  storage: {
    driver: 'local',
    upload_dir: './uploads',
    max_size: '25MB'
  },
  jobs: {
    driver: 'memory'
  },
  cache: {
    driver: 'memory'
  },
  tenancy: {
    enabled: false,
    mode: 'row_isolated'
  },
  i18n: {
    default_locale: 'en',
    supported: ['en', 'hi'],
    default_currency: 'INR',
    default_timezone: 'Asia/Kolkata'
  },
  security: {
    max_query_limit: 100,
    max_filter_count: 10,
    max_relation_depth: 2
  },
  sms: {
    provider: 'mock',
    sender_id: 'NANDI'
  }
};

/**
 * Parses INI/conf plain-text format with type coercion and section support
 */
export function parseConf(raw: string): Record<string, Record<string, any>> {
  const result: Record<string, Record<string, any>> = {};
  let currentSection = 'app';

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      currentSection = trimmed.slice(1, -1).trim();
      if (!result[currentSection]) result[currentSection] = {};
      continue;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let valStr = trimmed.slice(eqIndex + 1).trim();

    // Strip inline comments if outside quotes
    const commentIdx = valStr.search(/\s[#;]/);
    if (commentIdx !== -1) {
      valStr = valStr.slice(0, commentIdx).trim();
    }

    // Coerce value types
    let val: any = valStr;
    if ((valStr.startsWith('"') && valStr.endsWith('"')) || (valStr.startsWith("'") && valStr.endsWith("'"))) {
      val = valStr.slice(1, -1);
    } else if (valStr === 'true') {
      val = true;
    } else if (valStr === 'false') {
      val = false;
    } else if (!isNaN(Number(valStr)) && valStr !== '') {
      val = Number(valStr);
    } else if (valStr.startsWith('[') && valStr.endsWith(']')) {
      const items = valStr.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, ''));
      val = items.filter(Boolean);
    }

    if (!result[currentSection]) result[currentSection] = {};
    result[currentSection][key] = val;
  }

  return result;
}

/**
 * Serializes a configuration object back into clean INI/conf format for UI sync
 */
export function serializeConf(config: Record<string, Record<string, any>>): string {
  const lines: string[] = [
    '# ==============================================================================',
    '# 🐂 NANDI Framework Configuration (app.conf)',
    '# Auto-generated and managed by Nandi Configuration Engine',
    '# ==============================================================================',
    ''
  ];

  for (const [section, values] of Object.entries(config)) {
    lines.push(`[${section}]`);
    for (const [key, val] of Object.entries(values)) {
      if (Array.isArray(val)) {
        const formatted = val.map(item => `"${item}"`).join(', ');
        lines.push(`${key} = [${formatted}]`);
      } else if (typeof val === 'string') {
        lines.push(`${key} = "${val}"`);
      } else {
        lines.push(`${key} = ${val}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Loads Nandi config with 4-tier cascading overrides:
 * Layer 1: In-Memory DEFAULTS
 * Layer 2: /etc/nandi/app.conf (System-wide default)
 * Layer 3: Project app.conf (config/app.conf)
 * Layer 4: Local overrides (config/app.local.conf)
 * Layer 5: Environment variables (PORT, DATABASE_URL, NANDI_*)
 */
export function loadConfig(configPath?: string): NandiConfig {
  const resolvedPath = configPath || path.resolve(process.cwd(), 'config/app.conf');
  const localPath = path.resolve(path.dirname(resolvedPath), 'app.local.conf');
  const systemPath = '/etc/nandi/app.conf';

  let merged: any = JSON.parse(JSON.stringify(DEFAULTS));

  // Layer 2: System-wide config (/etc/nandi/app.conf)
  if (fs.existsSync(systemPath)) {
    try {
      const parsed = parseConf(fs.readFileSync(systemPath, 'utf-8'));
      applyParsed(merged, parsed);
    } catch {
      // Non-fatal if system config cannot be read
    }
  }

  // Layer 3: Project config (config/app.conf)
  if (fs.existsSync(resolvedPath)) {
    const parsed = parseConf(fs.readFileSync(resolvedPath, 'utf-8'));
    applyParsed(merged, parsed);
  }

  // Layer 4: Local overrides (config/app.local.conf)
  if (fs.existsSync(localPath)) {
    const parsed = parseConf(fs.readFileSync(localPath, 'utf-8'));
    applyParsed(merged, parsed);
  }

  // Layer 5: Environment variable overrides
  if (process.env.DATABASE_URL) merged.database.url = process.env.DATABASE_URL;
  if (process.env.NANDI_DB_URL) merged.database.url = process.env.NANDI_DB_URL;
  if (process.env.PORT) merged.app.port = parseInt(process.env.PORT, 10);
  if (process.env.NANDI_APP_PORT) merged.app.port = parseInt(process.env.NANDI_APP_PORT, 10);
  if (process.env.NODE_ENV) merged.app.env = process.env.NODE_ENV as any;
  if (process.env.NANDI_APP_MODE) merged.app.mode = process.env.NANDI_APP_MODE as any;

  // Validate configuration against Zod schema
  const parseResult = nandiConfigSchema.safeParse(merged);
  if (!parseResult.success) {
    const firstIssue = parseResult.error.issues[0];
    throw new NandiDiagnosticError({
      code: 'E_CONFIG_INVALID',
      category: 'CONFIG',
      message: `Invalid configuration at "${firstIssue.path.join('.')}": ${firstIssue.message}`,
      filePath: resolvedPath,
      why: `The configuration value for "${firstIssue.path.join('.')}" does not meet type constraints.`,
      suggestion: 'Check app.conf or environment variable overrides.'
    });
  }

  return Object.freeze(parseResult.data) as NandiConfig;
}

function applyParsed(target: any, source: Record<string, Record<string, any>>): void {
  for (const [sec, keys] of Object.entries(source)) {
    if (!target[sec]) target[sec] = {};
    for (const [k, v] of Object.entries(keys)) {
      target[sec][k] = v;
    }
  }
}

/**
 * Saves configuration back to file cleanly (UI sync)
 * Merges with existing on-disk configuration to preserve unedited sections and comments.
 */
export function saveConfig(config: Partial<NandiConfig>, targetPath?: string): void {
  const dest = targetPath || path.resolve(process.cwd(), 'config/app.conf');
  let current: any = {};
  if (fs.existsSync(dest)) {
    try {
      current = parseConf(fs.readFileSync(dest, 'utf-8'));
    } catch {
      current = {};
    }
  }

  for (const [section, values] of Object.entries(config)) {
    if (!current[section]) current[section] = {};
    if (typeof values === 'object' && values !== null && !Array.isArray(values)) {
      for (const [k, v] of Object.entries(values)) {
        current[section][k] = v;
      }
    } else {
      current[section] = values;
    }
  }

  const serialized = serializeConf(current);
  fs.writeFileSync(dest, serialized, 'utf-8');
}

/**
 * Watches configuration file for hot-reloading changes in development
 */
export function watchConfig(
  configPath: string,
  onChange: (newConfig: NandiConfig) => void
): () => void {
  let debounceTimer: NodeJS.Timeout | null = null;

  const listener = (curr: fs.Stats, prev: fs.Stats) => {
    if (curr.mtimeMs === prev.mtimeMs) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      try {
        const updated = loadConfig(configPath);
        onChange(updated);
      } catch (err: any) {
        console.error(`\x1b[31m[Nandi Config Watcher Error]\x1b[0m ${err.message}`);
      }
    }, 50);
  };

  fs.watchFile(configPath, { interval: 100 }, listener);

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    fs.unwatchFile(configPath, listener);
  };
}
