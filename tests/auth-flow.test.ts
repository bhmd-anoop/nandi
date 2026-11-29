import { test } from 'node:test';
import assert from 'node:assert';
import { createServer } from '../core/server/http.js';
import http from 'node:http';

test('NANDI Auth Flow & Login Screen Tests', async (t) => {
  const server = createServer({ mode: 'fullstack', appName: 'Test Suite App' });
  const testPort = 8991;

  await new Promise<void>((resolve) => server.listen(testPort, () => resolve()));

  const baseUrl = `http://localhost:${testPort}`;

  // Helper request
  async function request(method: string, path: string, body?: any, headers: Record<string, string> = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, headers: res.headers, text, json };
  }

  await t.test('1. GET /login serves dedicated Login Screen with HTML and Demo Pills', async () => {
    const res = await request('GET', '/login');
    assert.strictEqual(res.status, 200);
    assert.match(res.text, /Sign In/);
    assert.match(res.text, /Test Suite App/);
    assert.match(res.text, /admin@nandi.local/);
    assert.match(res.text, /One-Click Demo Logins/);
  });

  await t.test('2. POST /api/v1/auth/login fails with invalid credentials', async () => {
    const res = await request('POST', '/api/v1/auth/login', {
      email: 'admin@nandi.local',
      password: 'wrongpassword'
    });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.json.code, 'E_AUTH_INVALID_CREDENTIALS');
  });

  await t.test('3. POST /api/v1/auth/login succeeds with default admin account', async () => {
    const res = await request('POST', '/api/v1/auth/login', {
      email: 'admin@nandi.local',
      password: 'admin123'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'success');
    assert.ok(res.json.access_token);
    assert.ok(res.json.refresh_token);
    assert.strictEqual(res.json.user.role, 'admin');
    assert.strictEqual(res.json.user.email, 'admin@nandi.local');
  });

  await t.test('4. POST /api/v1/auth/register creates a new user account dynamically', async () => {
    const res = await request('POST', '/api/v1/auth/register', {
      email: 'doctor@hospital.org',
      password: 'doctorpassword',
      name: 'Dr. Jane Smith',
      role: 'desk_user'
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.json.status, 'success');
    assert.strictEqual(res.json.user.email, 'doctor@hospital.org');
    assert.strictEqual(res.json.user.role, 'desk_user');

    // Login with the newly registered user
    const loginRes = await request('POST', '/api/v1/auth/login', {
      email: 'doctor@hospital.org',
      password: 'doctorpassword'
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.json.user.name, 'Dr. Jane Smith');
  });

  await t.test('5. GET /api/v1/auth/users lists registered accounts without password leakage', async () => {
    const res = await request('GET', '/api/v1/auth/users');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.json.users));
    assert.ok(res.json.users.length >= 5); // 4 default + 1 registered

    for (const u of res.json.users) {
      assert.strictEqual(u.passwordHash, undefined, 'passwordHash must never be exposed');
      assert.ok(u.email);
      assert.ok(u.role);
    }
  });

  await t.test('6. GET /logout clears session and redirects', async () => {
    const res = await request('GET', '/logout');
    assert.strictEqual(res.status, 200);
    assert.match(res.text, /localStorage.removeItem/);
    assert.match(res.text, /\/login/);
  });

  // Clean up server
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
