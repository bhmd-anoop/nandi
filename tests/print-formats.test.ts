import assert from 'node:assert/strict';
import { PrintEngine } from '../core/print/engine.js';
import type { PrintFormatSpec } from '../core/print/types.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { createServer } from '../core/server/http.js';

async function runPrintFormatTests() {
  console.log('🖨️ NANDI Framework — Running Print Formats & Voucher Tests...\n');

  const engine = new PrintEngine();

  // =========================================================================
  // 1. Register Declarative Print Format Specification
  // =========================================================================
  console.log('▶ [1/3] Testing Print Format Specification Registration...');
  const donorCertificateSpec: PrintFormatSpec = {
    name: 'certificate',
    entity: 'Donor',
    title: 'Voluntary Blood Donor Appreciation Certificate',
    header: {
      organization_name: 'Demo Blood Centre',
      subtitle: 'Government Approved Blood Centre • DCGI License No: DL-884/2026',
      show_doc_badge: true
    },
    sections: [
      {
        title: 'Donor Information',
        columns: 2,
        fields: [
          { key: 'full_name', label: 'Donor Name', format: 'uppercase' },
          { key: 'donor_id', label: 'Registration No' },
          { key: 'blood_group', label: 'Blood Group', format: 'badge' },
          { key: 'donation_date', label: 'Donation Date', format: 'date' }
        ]
      },
      {
        title: 'Donation & Clinical Details',
        columns: 3,
        fields: [
          { key: 'bag_barcode', label: 'Blood Bag Unit' },
          { key: 'component_derived', label: 'Component Type' },
          { key: 'units_donated', label: 'Volume (ml)', suffix: ' ml' }
        ]
      }
    ],
    footer: {
      terms: 'This certificate honors your noble contribution in saving human lives.',
      signatory_label: 'Medical Officer in-Charge',
      show_timestamp: true
    }
  };

  engine.registerFormat(donorCertificateSpec);
  const found = engine.getFormat('Donor', 'certificate');
  assert.ok(found !== undefined);
  assert.equal(found.title, 'Voluntary Blood Donor Appreciation Certificate');
  console.log('  ✅ Print format specification registered and retrievable.');

  // =========================================================================
  // 2. Render Document with Formatting, Currency & Badges
  // =========================================================================
  console.log('\n▶ [2/3] Testing HTML Rendering with Currency, Dates & Badges...');
  const sampleDonor = {
    id: 'DNR-2026-00001',
    name: 'DNR-2026-00001',
    full_name: 'Aarav Sharma',
    donor_id: 'DNR-2026-00001',
    blood_group: 'O Positive',
    donation_date: '2026-10-16T10:00:00.000Z',
    bag_barcode: 'BAG-2026-00001',
    component_derived: 'Packed Red Blood Cells',
    units_donated: 450,
    docstatus: 1
  };

  const html = engine.render(donorCertificateSpec, sampleDonor);
  assert.ok(html.includes('Demo Blood Centre'));
  assert.ok(html.includes('AARAV SHARMA'));
  assert.ok(html.includes('O Positive'));
  assert.ok(html.includes('450 ml'));
  assert.ok(html.includes('SUBMITTED'));
  assert.ok(html.includes('@page {'));
  console.log('  ✅ High-fidelity HTML generated with print CSS, docstatus badge and uppercase filters.');

  // =========================================================================
  // 3. Live HTTP Endpoint: GET /api/v1/:entity/:id/print
  // =========================================================================
  console.log('\n▶ [3/3] Testing Live HTTP /print Endpoint Integration...');
  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const donorEntity = compileEntity({
    entity: 'Donor',
    label: 'Blood Donor',
    module: 'blood_bank',
    table_name: 'donors',
    fields: [
      { key: 'full_name', label: 'Full Name', type: 'string', required: true },
      { key: 'blood_group', label: 'Blood Group', type: 'string' }
    ]
  });

  db.syncTable(donorEntity);
  registry.register(donorEntity);

  const repo = registry.getRepository('Donor')!;
  const savedDoc = await repo.save({ id: 'DNR-99', full_name: 'Rohan Mehra', blood_group: 'B+' });

  const server = createServer({ registry, printEngine: engine, mode: 'fullstack', port: 0, apiKeys: ['test-admin-key'] });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;

  const unauthPrintRes = await fetch(`http://127.0.0.1:${port}/api/v1/Donor/DNR-99/print?format=certificate`);
  assert.equal(unauthPrintRes.status, 403);

  const printRes = await fetch(`http://127.0.0.1:${port}/api/v1/Donor/DNR-99/print?format=certificate`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(printRes.status, 200);
  assert.ok(printRes.headers.get('content-type')?.includes('text/html'));
  const printHtml = await printRes.text();
  assert.ok(printHtml.includes('ROHAN MEHRA'));
  assert.ok(printHtml.includes('Demo Blood Centre'));

  server.closeAllConnections?.();
  server.close();
  db.close();

  console.log('  ✅ HTTP /print route retrieved record and rendered printable HTML document.');
  console.log('\n🎉 ALL PRINT FORMATS & VOUCHER TESTS PASSED!\n');
  process.exit(0);
}

runPrintFormatTests().catch(err => {
  console.error('\n❌ Print formats test failed:', err);
  process.exit(1);
});
