import { test } from 'node:test';
import assert from 'node:assert';
import { createServer } from '../core/server/http.js';
import { OtpAuthEngine } from '../core/auth/otp.js';
import { createPaymentGateway } from '../core/payments/index.js';
import { generateCode128Svg, generateQrCodeSvg } from '../core/barcode/index.js';
import { NotificationDispatcher } from '../core/notifications/dispatcher.js';
import { MockSmsSender, MockWhatsAppSender, MockPushSender } from '../core/notifications/transports.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import path from 'node:path';
import fs from 'node:fs';

test('NANDI Universal Backend Capabilities Test Suite', async (t) => {
  const confPath = path.resolve('config/app.conf');
  const originalConf = fs.existsSync(confPath) ? fs.readFileSync(confPath, 'utf-8') : null;

  const dbPath = path.resolve('data/test-universal.db');
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  const db = new SQLiteAdapter(dbPath);
  const mockSms = new MockSmsSender();
  const mockWhatsApp = new MockWhatsAppSender();
  const mockPush = new MockPushSender();
  const notifs = new NotificationDispatcher(db, undefined, undefined, mockSms, mockWhatsApp, mockPush);

  const otpEngine = new OtpAuthEngine({
    jwtSecret: 'test-otp-secret-key-32ch-min-length',
    resendCooldownSeconds: 2,
    maxAttempts: 3,
    onSendSms: async (phone, msg) => {
      await notifs.send({ channel: 'sms', phoneTo: phone, message: msg });
    }
  });

  const paymentGateway = createPaymentGateway({ provider: 'mock' });

  const server = createServer({
    mode: 'api',
    notifications: notifs,
    otpEngine,
    paymentGateway,
    jwtSecret: 'test-otp-secret-key-32ch-min-length'
  });

  const testPort = 8994;
  await new Promise<void>((resolve) => server.listen(testPort, () => resolve()));
  const baseUrl = `http://localhost:${testPort}`;

  async function req(method: string, p: string, body?: any) {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text, headers: res.headers };
  }

  // 1. Customer OTP Auth Lifecycle
  await t.test('1. Customer Mobile OTP: Send, Cooldown, and Verification Flow', async () => {
    const phone = '9876543210';
    const sendRes = await req('POST', '/api/v1/auth/otp/send', { phone });
    assert.strictEqual(sendRes.status, 200);
    assert.strictEqual(sendRes.json.status, 'success');
    assert.strictEqual(sendRes.json.destination, phone);
    assert.strictEqual(sendRes.json.channel, 'sms');

    // Verify SMS was dispatched through the active mock transport
    const activeSms = notifs.getSmsSender() as MockSmsSender;
    assert.strictEqual(activeSms.sent.length, 1);
    assert.strictEqual(activeSms.sent[0].to, phone);
    assert.match(activeSms.sent[0].message, /verification code/);

    const devCode = sendRes.json.devCode;
    assert.ok(devCode, 'Dev OTP code must be present in non-production mode');

    // Test Cooldown prevention
    const rapidRes = await req('POST', '/api/v1/auth/otp/send', { phone });
    assert.strictEqual(rapidRes.status, 400); // Throws E_OTP_COOLDOWN diagnostic

    // Test Invalid Code verification
    const badVerify = await req('POST', '/api/v1/auth/otp/verify', { phone, code: '000000' });
    assert.strictEqual(badVerify.status, 400);

    // Test Valid Code verification
    const goodVerify = await req('POST', '/api/v1/auth/otp/verify', { phone, code: devCode });
    assert.strictEqual(goodVerify.status, 200);
    assert.strictEqual(goodVerify.json.status, 'success');
    assert.ok(goodVerify.json.token, 'Must return signed customer JWT');
    assert.strictEqual(goodVerify.json.user.phone, phone);
    assert.strictEqual(goodVerify.json.user.role, 'customer');
  });

  // 2. Unified Payments Engine
  await t.test('2. Unified Payments: Order Creation, Verification, and Webhook', async () => {
    // A. Create Order
    const orderRes = await req('POST', '/api/v1/payments/order', {
      amount: 499.00,
      currency: 'INR',
      order_id: 'TKT-2026-001',
      customer_name: 'Anoop Sharma',
      customer_phone: '9876543210'
    });
    assert.strictEqual(orderRes.status, 200);
    assert.ok(orderRes.json.order.gatewayOrderId);
    assert.strictEqual(orderRes.json.order.amount, 499);

    const orderId = orderRes.json.order.gatewayOrderId;

    // B. Verify Payment
    const verifyRes = await req('POST', '/api/v1/payments/verify', {
      gatewayOrderId: orderId,
      gatewayPaymentId: 'pay_test_998',
      gatewaySignature: 'sig_valid_123'
    });
    assert.strictEqual(verifyRes.status, 200);
    assert.strictEqual(verifyRes.json.verified, true);

    // C. Webhook processing
    const webhookRes = await req('POST', '/api/v1/payments/webhook', {
      event: 'payment.success',
      order_id: orderId,
      payment_id: 'pay_test_998',
      amount: 499
    });
    assert.strictEqual(webhookRes.status, 200);
    assert.strictEqual(webhookRes.json.event.eventType, 'payment.success');
    assert.strictEqual(webhookRes.json.event.verified, true);
  });

  // 3. Barcode & QR Code Engine
  await t.test('3. Barcode & QR Code: Vector SVG and Data URL Rendering', async () => {
    // A. Direct function unit test
    const qrSvg = generateQrCodeSvg('https://nandi.dev/tickets/TKT-001', { size: 150 });
    assert.match(qrSvg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(qrSvg, /<rect width="100%"/);

    const code128Svg = generateCode128Svg('SKU-99042', { height: 50 });
    assert.match(code128Svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(code128Svg, /SKU-99042/);

    // B. HTTP API: QR Code SVG
    const qrApiRes = await req('GET', '/api/v1/system/barcode?text=NANDI-TEST&format=qr');
    assert.strictEqual(qrApiRes.status, 200);
    assert.strictEqual(qrApiRes.headers.get('content-type'), 'image/svg+xml');
    assert.match(qrApiRes.text, /<svg/);

    // C. HTTP API: Code128 DataURL
    const barcodeJsonRes = await req('GET', '/api/v1/system/barcode?text=NANDI-128&format=code128&type=dataurl');
    assert.strictEqual(barcodeJsonRes.status, 200);
    assert.strictEqual(barcodeJsonRes.json.status, 'success');
    assert.match(barcodeJsonRes.json.dataUrl, /^data:image\/svg\+xml;base64,/);
  });

  // 4. Multi-Channel Notification Dispatcher
  await t.test('4. Notifications: SMS, WhatsApp, and Push Channels', async () => {
    // WhatsApp dispatch
    const waRes = await notifs.send({
      channel: 'whatsapp',
      phoneTo: '+919999999999',
      message: 'Your ticket is confirmed! Show QR at gate.'
    });
    assert.strictEqual(waRes.sent, true);
    assert.strictEqual(mockWhatsApp.sent.length, 1);
    assert.strictEqual(mockWhatsApp.sent[0].message, 'Your ticket is confirmed! Show QR at gate.');

    // Push notification dispatch
    const pushRes = await notifs.send({
      channel: 'push',
      pushTarget: '/topics/pos-alerts',
      title: 'Low Stock Alert',
      message: 'Item SKU-101 has dropped below reorder level.'
    });
    assert.strictEqual(pushRes.sent, true);
    assert.strictEqual(mockPush.sent.length, 1);
    assert.strictEqual(mockPush.sent[0].title, 'Low Stock Alert');
  });

  // 5. SMS & OTP Gateway Switcher API
  await t.test('5. SMS & OTP Service Management: Info, Delivery Test, and Hot-Swap Switch', async () => {
    // A. GET /api/v1/system/sms
    const infoRes = await req('GET', '/api/v1/system/sms');
    assert.strictEqual(infoRes.status, 200);
    assert.ok(infoRes.json.provider);

    // B. POST /api/v1/system/sms/test (Test mock provider)
    const testRes = await req('POST', '/api/v1/system/sms/test', {
      provider: 'mock',
      phone: '9123456789',
      message: 'Hello from SMS test!'
    });
    assert.strictEqual(testRes.status, 200);
    assert.strictEqual(testRes.json.status, 'success');
    assert.strictEqual(testRes.json.provider, 'mock');

    // C. POST /api/v1/system/sms/switch (Switch to MSG91 configuration)
    const switchRes = await req('POST', '/api/v1/system/sms/switch', {
      provider: 'msg91',
      auth_key: 'test_msg91_authkey_123',
      sender_id: 'NANDIB',
      template_id: 'flow_998877'
    });
    assert.strictEqual(switchRes.status, 200);
    assert.strictEqual(switchRes.json.provider, 'msg91');
    assert.match(switchRes.json.message, /switched to MSG91/);

    // D. Verify active provider changed
    const updatedInfo = await req('GET', '/api/v1/system/sms');
    assert.strictEqual(updatedInfo.json.provider, 'msg91');
    assert.strictEqual(updatedInfo.json.sender_id, 'NANDIB');
    assert.strictEqual(updatedInfo.json.auth_key_masked, 'tes***123'); // Verified masked!

    // E. Revert back to mock for testing
    await req('POST', '/api/v1/system/sms/switch', { provider: 'mock' });
  });

  // Clean up
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  if (originalConf !== null) fs.writeFileSync(confPath, originalConf, 'utf-8');
});
