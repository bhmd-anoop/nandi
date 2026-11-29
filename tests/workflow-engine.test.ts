import assert from 'node:assert';
import http from 'node:http';
import { createServer } from '../core/server/http.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { EntitySpec } from '../core/schema/types.js';
import { signJwt } from '../core/auth/token.js';
import { hashPassword } from '../core/auth/crypto.js';

console.log('🐂 NANDI Framework — Running Phase 08 Workflow & State Machine Tests...\n');

const jwtSecret = 'nandi-workflow-test-secret-32-chars!';

const users = [
  { id: 'usr_emp', email: 'emp@corp.com', passwordHash: hashPassword('pass'), role: 'Employee', name: 'Alice Employee' },
  { id: 'usr_mgr', email: 'mgr@corp.com', passwordHash: hashPassword('pass'), role: 'Manager', name: 'Bob Manager' },
  { id: 'usr_dir', email: 'dir@corp.com', passwordHash: hashPassword('pass'), role: 'Director', name: 'Carol Director' },
  { id: 'usr_fin', email: 'fin@corp.com', passwordHash: hashPassword('pass'), role: 'Finance', name: 'Dave Finance' }
];

const empToken = signJwt({ sub: 'usr_emp', role: 'Employee' }, jwtSecret);
const mgrToken = signJwt({ sub: 'usr_mgr', role: 'Manager' }, jwtSecret);
const dirToken = signJwt({ sub: 'usr_dir', role: 'Director' }, jwtSecret);
const finToken = signJwt({ sub: 'usr_fin', role: 'Finance' }, jwtSecret);

const adapter = new SQLiteAdapter(':memory:');
const registry = new EntityRegistry(adapter);

// ExpenseClaim Entity with multi-step state machine
const expenseSpec: EntitySpec = {
  entity: 'ExpenseClaim',
  label: 'Expense Claim',
  module: 'finance',
  table_name: 'expense_claims',
  workflow: {
    state_field: 'status',
    initial_state: 'Draft',
    states: ['Draft', 'Submitted', 'Approved', 'Rejected', 'Paid'],
    transitions: [
      {
        action: 'submit',
        label: 'Submit for Review',
        from: 'Draft',
        to: 'Submitted',
        roles: ['Employee', 'admin']
      },
      {
        action: 'manager_approve',
        label: 'Manager Approval',
        from: 'Submitted',
        to: 'Approved',
        roles: ['Manager', 'admin'],
        condition: 'amount <= 50000'
      },
      {
        action: 'director_approve',
        label: 'Director Approval',
        from: 'Submitted',
        to: 'Approved',
        roles: ['Director', 'admin'],
        condition: 'amount > 50000'
      },
      {
        action: 'reject',
        label: 'Reject Claim',
        from: 'Submitted',
        to: 'Rejected',
        roles: ['Manager', 'Director', 'admin'],
        requires_comment: true
      },
      {
        action: 'disburse',
        label: 'Disburse Payment',
        from: 'Approved',
        to: 'Paid',
        roles: ['Finance', 'admin']
      }
    ]
  },
  fields: [
    { key: 'title', label: 'Claim Description', type: 'string', required: true },
    { key: 'amount', label: 'Claim Amount', type: 'currency', required: true },
    { key: 'status', label: 'Claim Status', type: 'string', default: 'Draft' },
    { key: 'user_id', label: 'Employee ID', type: 'string' }
  ]
};

registry.register(expenseSpec);

const server = createServer({
  registry,
  jwtSecret,
  users,
  mode: 'api'
});

await new Promise<void>((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve());
});

const address = server.address() as any;
const baseUrl = `http://127.0.0.1:${address.port}`;

async function request(path: string, options: { method?: string; body?: any; token?: string } = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }

    const req = http.request(url, { method: options.method || 'GET', headers }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        let parsed: any;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
        resolve({ status: res.statusCode || 200, body: parsed });
      });
    });

    req.on('error', reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

try {
  // -------------------------------------------------------------
  // Test 1: Create Draft Claims
  // -------------------------------------------------------------
  console.log('▶ [1/4] Creating Test Claims (Small & Large)...');

  // Small claim ($15,000)
  const smallClaimRes = await request('/api/v1/expense_claims', {
    method: 'POST',
    token: empToken,
    body: { title: 'Conference Flights', amount: 15000, user_id: 'usr_emp' }
  });
  assert.strictEqual(smallClaimRes.status, 201);
  const smallClaimId = smallClaimRes.body.data.id;
  assert.strictEqual(smallClaimRes.body.data.status, 'Draft');

  // Large claim ($85,000)
  const largeClaimRes = await request('/api/v1/expense_claims', {
    method: 'POST',
    token: empToken,
    body: { title: 'Enterprise Server Upgrade', amount: 85000, user_id: 'usr_emp' }
  });
  assert.strictEqual(largeClaimRes.status, 201);
  const largeClaimId = largeClaimRes.body.data.id;

  console.log('  ✅ Initial draft claims created with initial_state "Draft".\n');

  // -------------------------------------------------------------
  // Test 2: Dynamic Action Discovery API (available-actions)
  // -------------------------------------------------------------
  console.log('▶ [2/4] Testing Dynamic Action Discovery API (available-actions)...');

  // For Employee on Draft: only "submit" is available
  const empActions = await request(`/api/v1/expense_claims/${smallClaimId}/available-actions`, { token: empToken });
  assert.strictEqual(empActions.status, 200);
  assert.strictEqual(empActions.body.data.length, 1);
  assert.strictEqual(empActions.body.data[0].action, 'submit');

  // Employee submits both claims
  await request(`/api/v1/expense_claims/${smallClaimId}/action/submit`, { method: 'POST', token: empToken });
  await request(`/api/v1/expense_claims/${largeClaimId}/action/submit`, { method: 'POST', token: empToken });

  // For Manager on Small Claim ($15k): condition "amount <= 50000" passes -> "manager_approve" & "reject"
  const mgrSmallActions = await request(`/api/v1/expense_claims/${smallClaimId}/available-actions`, { token: mgrToken });
  const mgrActionNames = mgrSmallActions.body.data.map((a: any) => a.action);
  assert.ok(mgrActionNames.includes('manager_approve'), 'Manager can approve claims <= $50,000');
  assert.ok(mgrActionNames.includes('reject'));

  // For Manager on Large Claim ($85k): condition "amount <= 50000" FAILS -> "manager_approve" is NOT available!
  const mgrLargeActions = await request(`/api/v1/expense_claims/${largeClaimId}/available-actions`, { token: mgrToken });
  const mgrLargeActionNames = mgrLargeActions.body.data.map((a: any) => a.action);
  assert.strictEqual(mgrLargeActionNames.includes('manager_approve'), false, 'Manager cannot approve claims > $50,000');
  assert.ok(mgrLargeActionNames.includes('reject'));

  // For Director on Large Claim ($85k): condition "amount > 50000" passes -> "director_approve" & "reject"
  const dirLargeActions = await request(`/api/v1/expense_claims/${largeClaimId}/available-actions`, { token: dirToken });
  const dirActionNames = dirLargeActions.body.data.map((a: any) => a.action);
  assert.ok(dirActionNames.includes('director_approve'), 'Director can approve claims > $50,000');

  console.log('  ✅ Action discovery dynamically evaluated roles and conditions.\n');

  // -------------------------------------------------------------
  // Test 3: Role Gates & Mandatory Justification Comments
  // -------------------------------------------------------------
  console.log('▶ [3/4] Testing Role Gates and Mandatory Justification Comments...');

  // 1. Employee tries to approve small claim -> 403 Forbidden
  const empApprove = await request(`/api/v1/expense_claims/${smallClaimId}/action/manager_approve`, {
    method: 'POST',
    token: empToken
  });
  assert.strictEqual(empApprove.status, 403, 'Unauthorized user must receive 403 Forbidden');
  assert.strictEqual(empApprove.body.code, 'E_PERMISSION_DENIED');

  // 2. Manager tries to reject without a comment -> 422 Unprocessable (requires_comment: true)
  const rejectWithoutComment = await request(`/api/v1/expense_claims/${smallClaimId}/action/reject`, {
    method: 'POST',
    token: mgrToken,
    body: {}
  });
  assert.strictEqual(rejectWithoutComment.status, 422, 'Must require comment when requires_comment is true');
  assert.strictEqual(rejectWithoutComment.body.code, 'E_WORKFLOW_COMMENT_REQUIRED');

  // 3. Manager approves small claim ($15k) -> 200 OK, moves to Approved
  const mgrApproveRes = await request(`/api/v1/expense_claims/${smallClaimId}/action/manager_approve`, {
    method: 'POST',
    token: mgrToken
  });
  assert.strictEqual(mgrApproveRes.status, 200);
  assert.strictEqual(mgrApproveRes.body.data.newState, 'Approved');
  assert.strictEqual(mgrApproveRes.body.data.record.status, 'Approved');

  console.log('  ✅ Role gates and mandatory audit comments strictly enforced.\n');

  // -------------------------------------------------------------
  // Test 4: Invalid State Transitions & End-to-End Disbursement
  // -------------------------------------------------------------
  console.log('▶ [4/4] Testing Invalid Transition Rejection & Final Disbursement...');

  // Finance tries to disburse small claim (now Approved) -> 200 OK, moves to Paid
  const disburseRes = await request(`/api/v1/expense_claims/${smallClaimId}/action/disburse`, {
    method: 'POST',
    token: finToken
  });
  assert.strictEqual(disburseRes.status, 200);
  assert.strictEqual(disburseRes.body.data.newState, 'Paid');

  // Attempting to submit or approve an already Paid claim -> 422 Invalid Transition
  const invalidAction = await request(`/api/v1/expense_claims/${smallClaimId}/action/submit`, {
    method: 'POST',
    token: empToken
  });
  assert.strictEqual(invalidAction.status, 422, 'Must reject transition not defined from "Paid" state');
  assert.strictEqual(invalidAction.body.code, 'E_WORKFLOW_INVALID_TRANSITION');

  console.log('  ✅ End-to-end lifecycle completed and illegal transition rejected.\n');

  console.log('🎉 ALL PHASE 08 WORKFLOW & STATE MACHINE TESTS PASSED!\n');
} finally {
  server.close();
}
