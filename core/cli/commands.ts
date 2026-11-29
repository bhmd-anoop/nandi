import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CompiledEntity } from '../schema/types.js';
import type { IDatabaseAdapter } from '../storage/adapter.js';

export function scaffoldProject(targetDir: string = '.'): void {
  const root = path.resolve(process.cwd(), targetDir);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }

  // Create config
  const configDir = path.join(root, 'config');
  if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });

  const confContent = `# 🐂 NANDI Application Configuration
[app]
name = "My Nandi App"
env = "development"
port = 8080

[database]
url = "sqlite://./data/app.db"
wal = true

[security]
jwt_secret = "change-this-secret-in-production"
`;
  fs.writeFileSync(path.join(configDir, 'app.conf'), confContent, 'utf-8');

  // Create modules directory
  const modulesDir = path.join(root, 'modules');
  if (!fs.existsSync(modulesDir)) fs.mkdirSync(modulesDir, { recursive: true });

  // Create initial sample module
  createModule('core', root);
  createEntity('core', 'User', root);
}

export function createModule(name: string, rootDir: string = process.cwd()): string {
  const cleanName = name.toLowerCase().trim();
  const modDir = path.join(rootDir, 'modules', cleanName);
  const entitiesDir = path.join(modDir, 'entities');
  const jobsDir = path.join(modDir, 'jobs');

  fs.mkdirSync(entitiesDir, { recursive: true });
  fs.mkdirSync(jobsDir, { recursive: true });

  const manifest = {
    name: cleanName,
    label: cleanName.charAt(0).toUpperCase() + cleanName.slice(1) + ' Module',
    version: '1.0.0',
    description: `Auto-generated ${cleanName} module for Nandi`,
    dependencies: []
  };

  fs.writeFileSync(
    path.join(modDir, 'module.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  return modDir;
}

export function createEntity(moduleName: string, entityName: string, rootDir: string = process.cwd()): string {
  const cleanMod = moduleName.toLowerCase().trim();
  const cleanEntity = entityName.charAt(0).toUpperCase() + entityName.slice(1).trim();
  const entitiesDir = path.join(rootDir, 'modules', cleanMod, 'entities');

  if (!fs.existsSync(entitiesDir)) {
    fs.mkdirSync(entitiesDir, { recursive: true });
  }

  const spec = {
    entity: cleanEntity,
    label: cleanEntity,
    module: cleanMod,
    table_name: `${cleanMod}_${cleanEntity.toLowerCase()}s`,
    version: '1.0.0',
    settings: {
      title_field: 'name',
      track_changes: true,
      soft_delete: true,
      optimistic_locking: true
    },
    fields: [
      { key: 'name', label: 'Name', type: 'string', required: true, searchable: true },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], default: 'Active' },
      { key: 'notes', label: 'Notes', type: 'text' }
    ]
  };

  const filePath = path.join(entitiesDir, `${cleanEntity.toLowerCase()}.json`);
  fs.writeFileSync(filePath, JSON.stringify(spec, null, 2), 'utf-8');
  return filePath;
}

export async function seedEntity(
  adapter: IDatabaseAdapter,
  entity: CompiledEntity,
  count: number = 10
): Promise<number> {
  const fields = entity.spec.fields.filter(f => f.key !== 'id');
  const rows: any[] = [];

  for (let i = 1; i <= count; i++) {
    const row: any = {
      id: randomUUID()
    };

    for (const f of fields) {
      switch (f.type) {
        case 'number':
          row[f.key] = Math.floor(Math.random() * 1000) + 1;
          break;
        case 'currency':
        case 'decimal':
          row[f.key] = (Math.random() * 50000 + 100).toFixed(2);
          break;
        case 'boolean':
          row[f.key] = Math.random() > 0.5;
          break;
        case 'email':
          row[f.key] = `testuser${i}@example.com`;
          break;
        case 'phone':
          row[f.key] = `+9198765432${i % 10}`;
          break;
        case 'date':
          row[f.key] = '2026-05-15';
          break;
        case 'datetime':
          row[f.key] = '2026-05-15T10:30:00Z';
          break;
        case 'select':
        case 'badge':
          const opts = f.options || ['Active', 'Pending'];
          row[f.key] = opts[i % opts.length];
          break;
        default:
          row[f.key] = `${f.label || f.key} #${i}`;
          break;
      }
    }

    rows.push(row);
  }

  const result = await adapter.bulkSave(entity, rows);
  return result.inserted;
}

export async function backupDatabase(adapter: IDatabaseAdapter, outputPath: string): Promise<string> {
  const resolved = path.resolve(process.cwd(), outputPath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  // Query master table list
  const tables = await adapter.query<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`
  );

  const snapshot: Record<string, any[]> = {};

  for (const t of tables) {
    const rows = await adapter.query(`SELECT * FROM "${t.name}"`);
    snapshot[t.name] = rows;
  }

  const dump = {
    framework: 'NANDI',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    tables: snapshot
  };

  fs.writeFileSync(resolved, JSON.stringify(dump, null, 2), 'utf-8');
  return resolved;
}

export async function restoreDatabase(adapter: IDatabaseAdapter, inputPath: string): Promise<{ tablesRestored: number; rowsRestored: number }> {
  const resolved = path.resolve(process.cwd(), inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Backup file not found: ${resolved}`);
  }

  const content = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
  if (content.framework !== 'NANDI' || !content.tables) {
    throw new Error(`Invalid NANDI backup file format: ${resolved}`);
  }

  let tableCount = 0;
  let rowCount = 0;

  for (const [tableName, rows] of Object.entries<any[]>(content.tables)) {
    if (rows.length === 0) continue;

    // Clear existing table data
    await adapter.execute(`DELETE FROM "${tableName}"`);

    const cols = Object.keys(rows[0]);
    const placeholders = cols.map(() => '?').join(', ');
    const sql = `INSERT INTO "${tableName}" (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders})`;

    for (const r of rows) {
      const vals = cols.map(c => r[c]);
      await adapter.execute(sql, vals);
      rowCount++;
    }

    tableCount++;
  }

  return { tablesRestored: tableCount, rowsRestored: rowCount };
}
