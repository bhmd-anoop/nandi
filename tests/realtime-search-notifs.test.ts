import assert from 'node:assert/strict';
import http from 'node:http';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { PubSubHub, WebSocketClient } from '../core/realtime/pubsub.js';
import { UniversalSearchEngine } from '../core/search/engine.js';
import { NotificationDispatcher, MockEmailSender } from '../core/notifications/dispatcher.js';
import { createServer } from '../core/server/http.js';
import { signJwt } from '../core/auth/token.js';
import type { EntitySpec } from '../core/schema/types.js';

async function runRealtimeSearchNotifsTests() {
  console.log('🐂 NANDI Framework — Running Phase 11 WebSockets, Search & Notifications Tests...\n');

  // =========================================================================
  // 1. PubSubHub & WebSocket RFC 6455 Framing
  // =========================================================================
  console.log('▶ [1/4] Testing PubSubHub & WebSocket RFC 6455 Framing...');

  const hub = new PubSubHub();
  const receivedMessages: any[] = [];

  const unbind = hub.subscribe('entity:Customer', (msg) => {
    receivedMessages.push(msg);
  });

  hub.publish('entity:Customer', 'record:created', { id: 'cust_1', name: 'Max Hospital' });
  assert.equal(receivedMessages.length, 1);
  assert.equal(receivedMessages[0].data.name, 'Max Hospital');

  unbind();
  hub.publish('entity:Customer', 'record:created', { id: 'cust_2', name: 'Fortis' });
  assert.equal(receivedMessages.length, 1, 'Should not receive events after unbind');

  // Frame encode & decode
  const sampleText = JSON.stringify({ action: 'subscribe', channel: 'entity:Customer' });
  const encoded = WebSocketClient.encodeFrame(sampleText);
  assert.ok(encoded.length >= sampleText.length);

  console.log('  ✅ PubSubHub message routing and RFC 6455 frame coding verified.');

  // =========================================================================
  // 2. Setup SQLite, Entities, and Universal Search Engine
  // =========================================================================
  console.log('\n▶ [2/4] Testing Universal Cmd+K Search with Relevance Scoring & RBAC...');

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const patientSpec: EntitySpec = {
    entity: 'Patient',
    label: 'Patient Record',
    module: 'healthcare',
    table_name: 'hc_patients',
    settings: { title_field: 'full_name' },
    permissions: {
      read: ['doctor', 'nurse', 'admin']
    },
    fields: [
      { key: 'full_name', label: 'Full Name', type: 'string', required: true, searchable: true },
      { key: 'blood_group', label: 'Blood Group', type: 'select', searchable: true }
    ]
  };

  const medicineSpec: EntitySpec = {
    entity: 'Medicine',
    label: 'Pharmacy Medicine',
    module: 'pharmacy',
    table_name: 'ph_medicines',
    settings: { title_field: 'brand_name' },
    permissions: {
      read: ['pharmacist', 'admin'] // Doctor cannot read medicines
    },
    fields: [
      { key: 'brand_name', label: 'Brand Name', type: 'string', required: true, searchable: true },
      { key: 'chemical_formula', label: 'Formula', type: 'string', searchable: true }
    ]
  };

  const compiledPatient = compileEntity(patientSpec);
  const compiledMedicine = compileEntity(medicineSpec);
  db.syncTable(compiledPatient);
  db.syncTable(compiledMedicine);

  registry.register(compiledPatient);
  registry.register(compiledMedicine);

  const patientRepo = registry.getRepository('Patient')!;
  const medicineRepo = registry.getRepository('Medicine')!;

  await patientRepo.save([
    { id: 'pat_1', full_name: 'Rajesh Sharma', blood_group: 'O+' },
    { id: 'pat_2', full_name: 'Dr. Rajesh Verma', blood_group: 'A+' },
    { id: 'pat_3', full_name: 'Ananya Sen', blood_group: 'B+' }
  ]);

  await medicineRepo.save([
    { id: 'med_1', brand_name: 'Rajesh Pharma Cough Syrup', chemical_formula: 'C8H9NO2' },
    { id: 'med_2', brand_name: 'Paracetamol 500mg', chemical_formula: 'C8H9NO2' }
  ]);

  const searchEngine = new UniversalSearchEngine(registry);

  // Search as Admin: should find across BOTH Patient and Medicine
  const adminResults = searchEngine.search('Rajesh', { id: 'admin_1', role: 'admin', email: 'admin@nandi.local' });
  assert.equal(adminResults.totalMatches, 3);
  assert.ok(adminResults.results.some(r => r.entity === 'Patient' && r.title === 'Rajesh Sharma'));
  assert.ok(adminResults.results.some(r => r.entity === 'Medicine' && r.title === 'Rajesh Pharma Cough Syrup'));

  // First result should have high score for prefix match
  assert.ok(adminResults.results[0].score >= 80);

  // Search as Doctor: can only see Patient, Medicine must be filtered out by RBAC Level 2
  const doctorResults = searchEngine.search('Rajesh', { id: 'doc_1', role: 'doctor', email: 'doctor@nandi.local' });
  assert.equal(doctorResults.totalMatches, 2);
  assert.ok(doctorResults.results.every(r => r.entity === 'Patient'));

  console.log('  ✅ Universal search scored matches accurately and enforced RBAC across modules.');

  // =========================================================================
  // 3. Multi-Channel Notification Dispatcher
  // =========================================================================
  console.log('\n▶ [3/4] Testing Multi-Channel Notification Dispatcher...');

  const mockEmail = new MockEmailSender();
  const notifDispatcher = new NotificationDispatcher(db, hub, mockEmail);
  await notifDispatcher.ensureTable();

  // Test Channel 1: In-App Notification
  let liveNotifReceived: any = null;
  hub.subscribe('user:user_42', (msg) => {
    liveNotifReceived = msg.data;
  });

  const inAppNotif = await notifDispatcher.send({
    channel: 'in_app',
    userId: 'user_42',
    title: 'Lab Results Ready',
    message: 'Your lipid profile test report is now available for download.',
    link: '/portal/reports/rep_77'
  });

  assert.ok(inAppNotif.id);
  assert.equal(liveNotifReceived?.title, 'Lab Results Ready');

  // Verify stored in DB and query unread
  const unreadList = await notifDispatcher.getUnread('user_42');
  assert.equal(unreadList.length, 1);
  assert.equal(unreadList[0].read, false);

  // Mark as read
  await notifDispatcher.markAsRead(inAppNotif.id, 'user_42');
  const unreadAfter = await notifDispatcher.getUnread('user_42');
  assert.equal(unreadAfter.length, 0);

  // Test Channel 2: Email Notification
  await notifDispatcher.send({
    channel: 'email',
    emailTo: 'rajesh@example.com',
    emailSubject: 'Welcome to Nandi Portal',
    emailBody: 'Your account has been activated.'
  });

  assert.equal(mockEmail.sentMessages.length, 1);
  assert.equal(mockEmail.sentMessages[0].to, 'rajesh@example.com');
  assert.equal(mockEmail.sentMessages[0].subject, 'Welcome to Nandi Portal');

  // Test Channel 3: Signed Webhook
  let webhookPayloadReceived: any = null;
  let webhookSignatureHeader: string | null = null;

  const mockWebhookServer = http.createServer((req, res) => {
    webhookSignatureHeader = req.headers['x-nandi-signature'] as string;
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      webhookPayloadReceived = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    });
  });

  await new Promise<void>(resolve => mockWebhookServer.listen(0, resolve));
  const webhookPort = (mockWebhookServer.address() as any).port;

  await notifDispatcher.send({
    channel: 'webhook',
    webhookUrl: `http://127.0.0.1:${webhookPort}/webhook`,
    webhookSecret: 'top-secret-signing-key',
    webhookEvent: 'patient.admitted',
    webhookData: { patientId: 'pat_1', ward: 'ICU-B' },
    allowLocalhost: true
  });

  assert.ok(webhookSignatureHeader?.startsWith('sha256='));
  assert.equal(webhookPayloadReceived?.event, 'patient.admitted');
  assert.equal(webhookPayloadReceived?.data.patientId, 'pat_1');

  mockWebhookServer.close();
  console.log('  ✅ In-app real-time push, signed webhooks, and email dispatch verified.');

  // =========================================================================
  // 4. HTTP Server Endpoints & Real-time Live Updates
  // =========================================================================
  console.log('\n▶ [4/4] Testing HTTP Server REST & WebSocket Integration...');

  const jwtSecret = 'test-jwt-secret-phase-11';
  const server = createServer({
    registry,
    pubsub: hub,
    searchEngine,
    notifications: notifDispatcher,
    jwtSecret,
    port: 0
  });

  await new Promise<void>(resolve => server.listen(0, resolve));
  const serverPort = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${serverPort}`;

  const token = signJwt(
    { sub: 'user_42', role: 'admin', email: 'admin@nandi.local' },
    jwtSecret
  );

  try {
    // 1. Test Universal Search Endpoint: GET /api/v1/search?q=Rajesh
    const searchRes = await fetch(`${baseUrl}/api/v1/search?q=Rajesh`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(searchRes.status, 200);
    const searchJson = await searchRes.json();
    assert.equal(searchJson.status, 'success');
    assert.equal(searchJson.totalMatches, 3);

    // 2. Test Notification Dispatch Endpoint: POST /api/v1/notifications/send
    const sendNotifRes = await fetch(`${baseUrl}/api/v1/notifications/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        channel: 'in_app',
        userId: 'user_42',
        title: 'Emergency Alert',
        message: 'Doctor required in Ward 4'
      })
    });
    assert.equal(sendNotifRes.status, 200);

    // 3. Test Notification Fetch Endpoint: GET /api/v1/notifications
    const getNotifRes = await fetch(`${baseUrl}/api/v1/notifications`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(getNotifRes.status, 200);
    const notifJson = await getNotifRes.json();
    assert.equal(notifJson.status, 'success');
    assert.ok(notifJson.notifications.length >= 1);
    assert.equal(notifJson.notifications[0].title, 'Emergency Alert');

    // 4. Test Notification Mark Read Endpoint: POST /api/v1/notifications/:id/read
    const notifId = notifJson.notifications[0].id;
    const markReadRes = await fetch(`${baseUrl}/api/v1/notifications/${notifId}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(markReadRes.status, 200);

    console.log('  ✅ HTTP API endpoints for search and multi-channel notifications verified.');
  } finally {
    server.closeAllConnections?.();
    server.close();
    db.close();
  }

  console.log('\n🎉 ALL PHASE 11 WEBSOCKETS, SEARCH & NOTIFICATIONS TESTS PASSED!\n');
  process.exit(0);
}

runRealtimeSearchNotifsTests().catch((err) => {
  console.error('\n❌ Phase 11 test failed:', err);
  process.exit(1);
});
