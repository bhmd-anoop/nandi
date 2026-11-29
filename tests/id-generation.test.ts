import assert from 'node:assert';
import { compileEntity } from '../core/schema/compiler.js';
import { EntitySpec } from '../core/schema/types.js';
import { randomUUID } from 'node:crypto';

console.log('🧪 Testing UUID & Autoincrement Field & ID Strategies in NANDI...');

// Test 1: Compile entity with uuid and autoincrement fields
const specWithFields: EntitySpec = {
  entity: 'DeviceLog',
  label: 'Device Log',
  module: 'telemetry',
  table_name: 'device_logs',
  fields: [
    { key: 'session_uuid', label: 'Session UUID', type: 'uuid', required: true },
    { key: 'sequence_num', label: 'Sequence Number', type: 'autoincrement', required: false },
    { key: 'payload', label: 'Payload', type: 'string' }
  ]
};

const compiled = compileEntity(specWithFields);
assert.ok(compiled, 'Entity with uuid & autoincrement compiled successfully');

// Test 2: Validate UUID format
const validUuid = randomUUID();
const validRecord = {
  id: 'log_01',
  session_uuid: validUuid,
  sequence_num: 1,
  payload: 'ping'
};

const parsed = compiled.validator.parse(validRecord);
assert.strictEqual(parsed.session_uuid, validUuid);
assert.strictEqual(parsed.sequence_num, 1);
console.log('  ✅ Valid UUID & Autoincrement parsed and validated correctly.');

// Test 3: Reject invalid UUID
assert.throws(() => {
  compiled.validator.parse({
    id: 'log_02',
    session_uuid: 'not-a-uuid',
    sequence_num: 2
  });
}, /Invalid UUID format/, 'Expected validator to reject invalid UUID string');
console.log('  ✅ Invalid UUID successfully rejected.');

// Test 4: Entity with id_strategy: 'autoincrement'
const autoIncSpec: EntitySpec = {
  entity: 'OrderCounter',
  label: 'Order Counter',
  module: 'sales',
  table_name: 'order_counters',
  settings: {
    id_strategy: 'autoincrement'
  },
  fields: [
    { key: 'order_ref', label: 'Order Reference', type: 'string', required: true }
  ]
};

const compiledAutoInc = compileEntity(autoIncSpec);
assert.ok(compiledAutoInc, 'Entity with id_strategy: autoincrement compiled successfully');
const orderParsed = compiledAutoInc.validator.parse({ order_ref: 'ORD-101' });
assert.strictEqual(orderParsed.order_ref, 'ORD-101');
console.log('  ✅ Entity with id_strategy: autoincrement compiled and permits optional id at creation.');

console.log('🎉 ALL UUID & AUTOINCREMENT TESTS PASSED!\n');
