import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { TenancyEngine } from '../core/tenancy/engine.js';
import { I18nEngine } from '../core/i18n/engine.js';
import { formatIndianNumber, formatCurrency, formatDateTime } from '../core/i18n/formatters.js';
import { createServer } from '../core/server/http.js';
import { signJwt } from '../core/auth/token.js';
import type { EntitySpec } from '../core/schema/types.js';

async function runTenancyAndI18nTests() {
  console.log('🐂 NANDI Framework — Running Phase 13 Multi-Tenancy & i18n Tests...\n');

  // =========================================================================
  // 1. Regional Localization & Number Formatting (Lakhs / Crores)
  // =========================================================================
  console.log('▶ [1/4] Testing Regional Indian Numbering & Currency Formatters...');

  assert.equal(formatIndianNumber(1000), '1,000.00');
  assert.equal(formatIndianNumber(100000), '1,00,000.00', '1 Lakh formatting');
  assert.equal(formatIndianNumber(10000000), '1,00,00,000.00', '1 Crore formatting');
  assert.equal(formatIndianNumber(12345678.50), '1,23,45,678.50');

  assert.equal(formatCurrency(250000, 'INR'), '₹ 2,50,000.00');

  const testDate = new Date('2026-08-15T09:30:00Z');
  const formattedDt = formatDateTime(testDate, 'Asia/Kolkata', 'en-IN');
  assert.ok(formattedDt.includes('2026'));
  assert.ok(formattedDt.includes('Aug') || formattedDt.includes('15'));

  console.log('  ✅ Indian Lakhs/Crores numbering and INR currency formatting verified.');

  // =========================================================================
  // 2. Translation & Multi-Language (i18n) Engine
  // =========================================================================
  console.log('\n▶ [2/4] Testing Multi-Language Translation (i18n) & RTL Detection...');

  const i18n = new I18nEngine('en');

  assert.equal(i18n.t('action.save', 'en'), 'Save');
  assert.equal(i18n.t('action.save', 'hi'), 'सहेजें');
  assert.equal(i18n.t('state.approved', 'hi'), 'स्वीकृत');
  assert.equal(i18n.t('state.draft', 'hi'), 'प्रारूप');

  // Param interpolation
  i18n.registerTranslations('hi', { 'greeting': 'नमस्ते {name} जी!' });
  assert.equal(i18n.t('greeting', 'hi', { name: 'अनूप' }), 'नमस्ते अनूप जी!');

  // RTL detection
  assert.equal(i18n.isRTL('ar'), true);
  assert.equal(i18n.isRTL('he'), true);
  assert.equal(i18n.isRTL('hi'), false);
  assert.equal(i18n.isRTL('en'), false);

  console.log('  ✅ English and Hindi dictionary lookups, parameter interpolation, and RTL verified.');

  // =========================================================================
  // 3. Multi-Tenancy Row-Level Isolation Setup
  // =========================================================================
  console.log('\n▶ [3/4] Testing Multi-Tenancy Data Isolation & Anti-Cross-Tenant Protection...');

  const tenancy = new TenancyEngine([
    { id: 'apollo', name: 'Apollo Hospitals Group', currency: 'INR' },
    { id: 'fortis', name: 'Fortis Healthcare', currency: 'INR' }
  ]);

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const invoiceSpec: EntitySpec = {
    entity: 'Invoice',
    label: 'Medical Bill',
    module: 'billing',
    table_name: 'bill_invoices',
    settings: {
      multi_tenant: true
    },
    fields: [
      { key: 'tenant_id', label: 'Tenant ID', type: 'string', required: true },
      { key: 'invoice_no', label: 'Invoice #', type: 'string', required: true },
      { key: 'amount', label: 'Amount', type: 'currency', required: true },
      { key: 'patient_name', label: 'Patient Name', type: 'string', required: true }
    ]
  };

  const compiledInvoice = compileEntity(invoiceSpec);
  db.syncTable(compiledInvoice);
  registry.register(compiledInvoice);

  const jwtSecret = 'test-tenancy-jwt-secret';
  const server = createServer({ registry, tenancy, i18n, jwtSecret, apiKeys: ['adminkey'], port: 0 });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const serverPort = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${serverPort}`;

  const apolloToken = signJwt({ sub: 'user_apollo_admin', tenant_id: 'apollo', role: 'admin' }, jwtSecret);
  const fortisToken = signJwt({ sub: 'user_fortis_admin', tenant_id: 'fortis', role: 'admin' }, jwtSecret);

  try {
    // 1. Apollo creates an invoice
    const createRes1 = await fetch(`${baseUrl}/api/v1/invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apolloToken}`
      },
      body: JSON.stringify({
        invoice_no: 'INV-APOLLO-001',
        amount: 85000,
        patient_name: 'Vikas Sharma'
      })
    });

    assert.equal(createRes1.status, 201);
    const apolloInvoice = (await createRes1.json()).data;
    assert.equal(apolloInvoice.tenant_id, 'apollo', 'Tenant ID should be auto-injected from auth context');

    // 2. Fortis creates an invoice
    const createRes2 = await fetch(`${baseUrl}/api/v1/invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fortisToken}`
      },
      body: JSON.stringify({
        invoice_no: 'INV-FORTIS-101',
        amount: 42000,
        patient_name: 'Pooja Nair'
      })
    });
    assert.equal(createRes2.status, 201);
    const fortisInvoice = (await createRes2.json()).data;
    assert.equal(fortisInvoice.tenant_id, 'fortis');

    // 3. Query as Apollo: Fortis records must NOT appear
    const apolloListRes = await fetch(`${baseUrl}/api/v1/invoice`, {
      headers: { Authorization: `Bearer ${apolloToken}` }
    });
    assert.equal(apolloListRes.status, 200);
    const apolloList = (await apolloListRes.json()).data;
    assert.equal(apolloList.length, 1);
    assert.equal(apolloList[0].invoice_no, 'INV-APOLLO-001');

    // 4. Query as Fortis: Apollo records must NOT appear
    const fortisListRes = await fetch(`${baseUrl}/api/v1/invoice`, {
      headers: { Authorization: `Bearer ${fortisToken}` }
    });
    assert.equal(fortisListRes.status, 200);
    const fortisList = (await fortisListRes.json()).data;
    assert.equal(fortisList.length, 1);
    assert.equal(fortisList[0].invoice_no, 'INV-FORTIS-101');

    // 5. Cross-Tenant Anti-IDOR Attack: Fortis tries to access Apollo's record by ID
    const crossAccessRes = await fetch(`${baseUrl}/api/v1/invoice/${apolloInvoice.id}`, {
      headers: { Authorization: `Bearer ${fortisToken}` }
    });
    assert.equal(crossAccessRes.status, 403, 'Cross-tenant access must return 403 Forbidden');
    const crossJson = await crossAccessRes.json();
    assert.equal(crossJson.code, 'E_TENANT_ISOLATION_VIOLATION');

    // 6. Cross-Tenant Mutation Attack: Fortis tries to update Apollo's record
    const crossUpdateRes = await fetch(`${baseUrl}/api/v1/invoice/${apolloInvoice.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fortisToken}`
      },
      body: JSON.stringify({ amount: 999999 })
    });
    assert.equal(crossUpdateRes.status, 403);

    // 7. Header-based Tenant Resolution with X-Tenant-ID
    const headerTenantList = await fetch(`${baseUrl}/api/v1/invoice`, {
      headers: {
        'X-Tenant-ID': 'apollo',
        'X-Nandi-API-Key': 'adminkey'
      }
    });
    assert.equal(headerTenantList.status, 200);
    const headerListJson = await headerTenantList.json();
    assert.equal(headerListJson.data.length, 1);
    assert.equal(headerListJson.data[0].invoice_no, 'INV-APOLLO-001');

    console.log('  ✅ Complete tenant data isolation and cross-tenant attack prevention verified.');

    // =========================================================================
    // 4. Localization HTTP Endpoint
    // =========================================================================
    console.log('\n▶ [4/4] Testing HTTP i18n Dictionary Endpoint...');

    const i18nRes = await fetch(`${baseUrl}/api/v1/system/i18n/hi`);
    assert.equal(i18nRes.status, 200);
    const i18nJson = await i18nRes.json();
    assert.equal(i18nJson.locale, 'hi');
    assert.equal(i18nJson.dictionary['action.save'], 'सहेजें');
    assert.equal(i18nJson.isRTL, false);

    console.log('  ✅ /api/v1/system/i18n/:locale returned localized strings.');
  } finally {
    server.closeAllConnections?.();
    server.close();
    db.close();
  }

  // =========================================================================
  // 5. Separate-Database-Per-Tenant Mode (db_isolated)
  // =========================================================================
  console.log('\n▶ [5/5] Testing db_isolated Separate-Database-Per-Tenant Mode...');
  const tmpTenantsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nandi-db-isolated-'));
  const baseDb = new SQLiteAdapter(':memory:');
  const baseReg = new EntityRegistry(baseDb);
  baseReg.register(invoiceSpec);

  const isolatedTenancy = new TenancyEngine({
    mode: 'db_isolated',
    dbUrlTemplate: `sqlite://${path.join(tmpTenantsDir, '{tenantId}.db')}`
  });
  const { TenantDatabaseManager } = await import('../core/tenancy/db-manager.js');
  const dbManager = new TenantDatabaseManager(isolatedTenancy);

  const isoSecret = 'test-isolated-tenancy-secret-32chars!';
  const isoServer = createServer({
    registry: baseReg,
    tenancy: isolatedTenancy,
    tenantDbManager: dbManager,
    mode: 'api',
    port: 0,
    jwtSecret: isoSecret,
    apiKeys: ['adminkey']
  });
  await new Promise<void>((resolve) => isoServer.listen(0, resolve));
  const isoPort = (isoServer.address() as any).port;
  const isoBaseUrl = `http://127.0.0.1:${isoPort}`;

  try {
    // Provision school_a via admin API
    const provRes = await fetch(`${isoBaseUrl}/api/v1/system/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nandi-API-Key': 'adminkey' },
      body: JSON.stringify({ id: 'school_a', name: 'School Alpha' })
    });
    assert.equal(provRes.status, 201);

    const tokenA = signJwt({ id: 'usr_a', role: 'user', tenant_id: 'school_a' }, isoSecret);
    const tokenB = signJwt({ id: 'usr_b', role: 'user', tenant_id: 'school_b' }, isoSecret);

    // Save same record ID "REC-1" in both tenants' separate SQLite DBs
    const createA = await fetch(`${isoBaseUrl}/api/v1/invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ id: 'REC-1', invoice_no: 'SCH-A-001', amount: 1000, patient_name: 'Student A' })
    });
    assert.equal(createA.status, 201);

    const createB = await fetch(`${isoBaseUrl}/api/v1/invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ id: 'REC-1', invoice_no: 'SCH-B-999', amount: 2000, patient_name: 'Student B' })
    });
    assert.equal(createB.status, 201);

    // Verify separate files exist on disk and cache keys don't collide
    assert.ok(fs.existsSync(path.join(tmpTenantsDir, 'school_a.db')));
    assert.ok(fs.existsSync(path.join(tmpTenantsDir, 'school_b.db')));

    const getA = await (await fetch(`${isoBaseUrl}/api/v1/invoice/REC-1`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    })).json();
    const getB = await (await fetch(`${isoBaseUrl}/api/v1/invoice/REC-1`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    })).json();

    assert.equal(getA.data.invoice_no, 'SCH-A-001');
    assert.equal(getB.data.invoice_no, 'SCH-B-999');

    // Verify audit endpoint can target isolated tenant DB
    const auditRes = await fetch(`${isoBaseUrl}/api/v1/system/audit/verify?tenant_id=school_a`, {
      headers: { 'X-Nandi-API-Key': 'adminkey' }
    });
    assert.equal(auditRes.status, 200);

    console.log('  ✅ db_isolated separate SQLite DBs, zero cache collisions, and tenant audit verify passed.');
  } finally {
    await dbManager.closeAll();
    isoServer.closeAllConnections?.();
    isoServer.close();
    baseDb.close();
    fs.rmSync(tmpTenantsDir, { recursive: true, force: true });
  }

  console.log('\n🎉 ALL PHASE 13 MULTI-TENANCY & i18n TESTS PASSED!\n');
  process.exit(0);
}

runTenancyAndI18nTests().catch((err) => {
  console.error('\n❌ Phase 13 test failed:', err);
  process.exit(1);
});
