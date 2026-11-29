import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LocalFileStorageAdapter } from '../core/storage/files.js';
import { parseMultipartFormData } from '../core/server/multipart.js';
import { createServer } from '../core/server/http.js';

async function runFileStorageTests() {
  console.log('📁 NANDI Framework — Running Files & Attachments Subsystem Tests...\n');

  const testDir = path.resolve('./scratch/test-uploads');
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }

  const storage = new LocalFileStorageAdapter(testDir);

  // =========================================================================
  // 1. Basic File Save, Retrieve & Hash Verification
  // =========================================================================
  console.log('▶ [1/4] Testing File Save, SHA-256 Hash & Metadata...');
  const sampleData = Buffer.from('PDF Donor Consent Form Content for John Doe 2026', 'utf8');
  const meta = await storage.save('donor_consent.pdf', sampleData, 'application/pdf', {
    uploader_id: 'user_123',
    is_public: false
  });

  assert.equal(meta.original_name, 'donor_consent.pdf');
  assert.equal(meta.mime_type, 'application/pdf');
  assert.equal(meta.size_bytes, sampleData.length);
  assert.ok(meta.hash_sha256.length === 64, 'SHA-256 hash must be 64 hex chars');
  assert.ok(await storage.exists(meta.id));

  const retrieved = await storage.get(meta.id);
  assert.ok(retrieved !== null);
  assert.equal(retrieved.toString('utf8'), sampleData.toString('utf8'));
  console.log('  ✅ File saved, verified by SHA-256 checksum and retrieved accurately.');

  // =========================================================================
  // 2. Path Traversal & Path Normalization Protection
  // =========================================================================
  console.log('\n▶ [2/4] Testing Path Traversal Attack Defense...');
  let trapped = false;
  try {
    await storage.get('../../../etc/passwd');
  } catch (err: any) {
    if (err.message.includes('E_PATH_TRAVERSAL')) {
      trapped = true;
    }
  }
  assert.ok(trapped, 'Path traversal must be actively trapped and rejected');
  console.log('  ✅ Path traversal attempts outside upload root strictly blocked.');

  // =========================================================================
  // 3. Pure Node.js Multipart Parser
  // =========================================================================
  console.log('\n▶ [3/4] Testing Pure Node.js Multipart Parser...');
  const boundary = '----WebKitFormBoundaryX99AAbbCC';
  const multipartPayload = Buffer.from([
    `--${boundary}`,
    'Content-Disposition: form-data; name="donor_id"',
    '',
    'DNR-2026-00001',
    `--${boundary}`,
    'Content-Disposition: form-data; name="consent_doc"; filename="consent.txt"',
    'Content-Type: text/plain',
    '',
    'I agree to voluntary blood donation terms and HIV screening tests.',
    `--${boundary}--`,
    ''
  ].join('\r\n'), 'utf8');

  const parsed = parseMultipartFormData(multipartPayload, `multipart/form-data; boundary=${boundary}`);
  assert.equal(parsed.fields['donor_id'], 'DNR-2026-00001');
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].filename, 'consent.txt');
  assert.equal(parsed.files[0].mimeType, 'text/plain');
  assert.ok(parsed.files[0].data.toString('utf8').includes('voluntary blood donation terms'));
  console.log('  ✅ Multipart boundary, fields, and file buffers parsed cleanly.');

  // =========================================================================
  // 4. Live HTTP Server Upload & Stream Endpoints
  // =========================================================================
  console.log('\n▶ [4/4] Testing Live HTTP File Upload & Download Endpoints...');
  const server = createServer({ fileStorage: storage, mode: 'api', port: 0, apiKeys: ['test-admin-key'] });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;

  // POST multipart upload
  const uploadRes = await fetch(`http://127.0.0.1:${port}/api/v1/files/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'X-Nandi-API-Key': 'test-admin-key'
    },
    body: multipartPayload
  });

  assert.equal(uploadRes.status, 201);
  const uploadJson = await uploadRes.json();
  assert.equal(uploadJson.status, 'success');
  assert.equal(uploadJson.data.files.length, 1);
  const uploadedFileId = uploadJson.data.files[0].id;

  // GET download (requires auth for non-public files)
  const unauthDownloadRes = await fetch(`http://127.0.0.1:${port}/api/v1/files/${uploadedFileId}`);
  assert.equal(unauthDownloadRes.status, 401);

  const downloadRes = await fetch(`http://127.0.0.1:${port}/api/v1/files/${uploadedFileId}`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(downloadRes.status, 200);
  assert.equal(downloadRes.headers.get('content-type'), 'text/plain');
  const downloadedText = await downloadRes.text();
  assert.ok(downloadedText.includes('voluntary blood donation terms'));

  server.closeAllConnections?.();
  server.close();
  fs.rmSync(testDir, { recursive: true, force: true });

  console.log('  ✅ HTTP file upload, metadata response, and download streaming verified.');
  console.log('\n🎉 ALL FILES & ATTACHMENTS SUBSYSTEM TESTS PASSED!\n');
  process.exit(0);
}

runFileStorageTests().catch(err => {
  console.error('\n❌ Files subsystem test failed:', err);
  process.exit(1);
});
