import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseConf,
  serializeConf,
  loadConfig,
  saveConfig,
  watchConfig,
  DEFAULTS
} from '../core/config/loader.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🐂 NANDI Framework — Running Phase 02 Config Engine Tests...\n');

const testDir = path.resolve(process.cwd(), 'tests/temp_config');
if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

const testConfPath = path.join(testDir, 'app.conf');
const testLocalPath = path.join(testDir, 'app.local.conf');

// -------------------------------------------------------------
// Test 1: Parser & Type Coercion
// -------------------------------------------------------------
console.log('▶ [1/5] Testing INI/Conf Parser & Type Coercion...');
const rawIni = `
# Master Application Configuration
[app]
name = "My Test App"
port = 9000
mode = "api"
active = true ; inline comment test
weight = 42.5

[database]
url = "sqlite://./test.db"

[modules]
enabled = ["crm", "billing", "inventory"]
`;

const parsed = parseConf(rawIni);
assert.strictEqual(parsed.app.name, 'My Test App');
assert.strictEqual(parsed.app.port, 9000);
assert.strictEqual(parsed.app.mode, 'api');
assert.strictEqual(parsed.app.active, true);
assert.strictEqual(parsed.app.weight, 42.5);
assert.strictEqual(parsed.database.url, 'sqlite://./test.db');
assert.deepStrictEqual(parsed.modules.enabled, ['crm', 'billing', 'inventory']);
console.log('  ✅ INI parsed with correct type coercion for booleans, numbers, and arrays.\n');

// -------------------------------------------------------------
// Test 2: 4-Tier Cascading Overrides
// -------------------------------------------------------------
console.log('▶ [2/5] Testing 4-Tier Cascading Hierarchy...');
// Tier 2: Base config
fs.writeFileSync(testConfPath, `
[app]
name = "Base Name"
port = 8080

[database]
url = "sqlite://./base.db"
`);

// Tier 3: Local override (developer local override)
fs.writeFileSync(testLocalPath, `
[app]
port = 8888
`);

// Tier 4: Environment variable override
process.env.NANDI_APP_PORT = '9999';
process.env.DATABASE_URL = 'sqlite://./env_override.db';

const loaded = loadConfig(testConfPath);

// App name came from base config
assert.strictEqual(loaded.app.name, 'Base Name');
// Port came from Environment variable (Tier 4 overrides Tier 3 local port 8888)
assert.strictEqual(loaded.app.port, 9999);
// Database came from DATABASE_URL
assert.strictEqual(loaded.database.url, 'sqlite://./env_override.db');

// Clean up env
delete process.env.NANDI_APP_PORT;
delete process.env.DATABASE_URL;

// Reload without env override -> port should be 8888 (from app.local.conf)
const localLoaded = loadConfig(testConfPath);
assert.strictEqual(localLoaded.app.port, 8888);
console.log('  ✅ 4-tier cascade correctly prioritized ENV > local.conf > app.conf > defaults.\n');

// -------------------------------------------------------------
// Test 3: Serialization & Round-Trip Sync
// -------------------------------------------------------------
console.log('▶ [3/5] Testing Two-Way Configuration Serializer (UI Sync)...');
const configToSerialize = {
  app: { name: 'Serialized App', port: 8080, mode: 'fullstack' },
  database: { url: 'sqlite://./data/nandi.db' },
  modules: { enabled: ['crm', 'auth'] }
};

const serialized = serializeConf(configToSerialize);
assert.ok(serialized.includes('[app]'));
assert.ok(serialized.includes('name = "Serialized App"'));
assert.ok(serialized.includes('port = 8080'));
assert.ok(serialized.includes('enabled = ["crm", "auth"]'));

const roundTrip = parseConf(serialized);
assert.strictEqual(roundTrip.app.name, 'Serialized App');
assert.strictEqual(roundTrip.app.port, 8080);
assert.deepStrictEqual(roundTrip.modules.enabled, ['crm', 'auth']);
console.log('  ✅ Configuration serialized and round-tripped with 100% fidelity.\n');

// -------------------------------------------------------------
// Test 4: Zod Config Schema Validation & Error Reporting
// -------------------------------------------------------------
console.log('▶ [4/5] Testing Config Schema Guard (Zod Validation)...');
if (fs.existsSync(testLocalPath)) fs.unlinkSync(testLocalPath);
fs.writeFileSync(testConfPath, `
[app]
name = "Invalid Port App"
port = 999999  # Invalid port! Exceeds 65535
`);

let caughtInvalid = false;
try {
  loadConfig(testConfPath);
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_CONFIG_INVALID');
  assert.strictEqual(err.category, 'CONFIG');
  assert.ok(err.message.includes('app.port'));
  caughtInvalid = true;
}

assert.ok(caughtInvalid, 'Must catch invalid port and throw NandiDiagnosticError');
console.log('  ✅ Schema guard caught invalid config value and emitted structured diagnostic.\n');

// -------------------------------------------------------------
// Test 5: Hot-Reloading Watcher
// -------------------------------------------------------------
console.log('▶ [5/5] Testing Hot-Reloading Watcher...');
fs.writeFileSync(testConfPath, `
[app]
name = "Initial Name"
port = 8080
`);
if (fs.existsSync(testLocalPath)) fs.unlinkSync(testLocalPath); // Remove local override for pure test

let watcherTriggered = false;
let watcherNewName = '';

const stopWatching = watchConfig(testConfPath, (newConfig) => {
  watcherTriggered = true;
  watcherNewName = newConfig.app.name;
});

// Ensure mtime tick advances
await new Promise(r => setTimeout(r, 150));

// Simulate editing app.conf
fs.writeFileSync(testConfPath, `
[app]
name = "Hot Reloaded Name"
port = 8080
`);

await new Promise(r => setTimeout(r, 400));
stopWatching();

assert.ok(watcherTriggered, 'Config watcher should trigger on file change');
assert.strictEqual(watcherNewName, 'Hot Reloaded Name', 'Updated name must match reloaded file');
console.log('  ✅ Hot-reloading watcher detected file change and reloaded configuration.\n');

// Clean up temp test directory
fs.rmSync(testDir, { recursive: true, force: true });

console.log('🎉 ALL PHASE 02 CONFIG ENGINE TESTS PASSED!\n');
