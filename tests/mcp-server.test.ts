import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { McpToolRegistry } from '../core/ai/mcp.js';
import { createServer } from '../core/server/http.js';

async function runMcpServerTests() {
  console.log('🤖 NANDI Framework — Running Model Context Protocol (MCP) AI Server Tests...\n');

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const donorEntity = compileEntity({
    entity: 'Donor',
    label: 'Blood Donor',
    module: 'blood_bank',
    table_name: 'donors',
    fields: [
      { key: 'full_name', label: 'Full Name', type: 'string', required: true },
      { key: 'blood_group', label: 'Blood Group', type: 'string' },
      { key: 'units_donated', label: 'Units Donated', type: 'number', default: 1 }
    ],
    permissions: {
      read: ['*'],
      create: ['medical_officer', 'admin']
    }
  });

  db.syncTable(donorEntity);
  registry.register(donorEntity);

  const repo = registry.getRepository('Donor')!;
  await repo.save({ id: 'DNR-1', full_name: 'Dr. Vikram Sarabhai', blood_group: 'AB+' });

  const mcpRegistry = new McpToolRegistry();
  mcpRegistry.registerEntity(donorEntity, repo);

  // =========================================================================
  // 1. Tool Generation & Permission Scoping
  // =========================================================================
  console.log('▶ [1/4] Testing Tool Generation & Permission Scoping...');
  const tools = mcpRegistry.getAuthorizedTools({ userId: 'u1', roles: ['user'] });
  assert.ok(tools.length >= 3);
  assert.ok(tools.some(t => t.name === 'query_donors'));
  assert.ok(tools.some(t => t.name === 'get_donor_by_id'));
  assert.ok(tools.some(t => t.name === 'describe_donor_schema'));
  console.log('  ✅ MCP tools dynamically derived with JSON input schemas.');

  // =========================================================================
  // 2. Direct Tool Execution & Untrusted Data Disclaimer
  // =========================================================================
  console.log('\n▶ [2/4] Testing Tool Execution & Prompt Injection Defense...');
  const queryResult = await mcpRegistry.executeTool(
    'query_donors',
    { limit: 10 },
    { userId: 'u1', roles: ['user'] }
  );

  assert.equal(queryResult.isError, undefined);
  assert.ok(queryResult.content.length > 0);
  const parsedContent = JSON.parse(queryResult.content[0].text);
  assert.ok(parsedContent._security_notice.includes('untrusted user data'));
  assert.equal(parsedContent.count, 1);
  assert.equal(parsedContent.records[0].full_name, 'Dr. Vikram Sarabhai');
  console.log('  ✅ Tool executed safely with anti-prompt-injection security wrapper.');

  // =========================================================================
  // 3. Live HTTP JSON-RPC 2.0 /api/v1/mcp Endpoint
  // =========================================================================
  console.log('\n▶ [3/4] Testing Live HTTP JSON-RPC 2.0 /api/v1/mcp Endpoint...');
  const server = createServer({ registry, mcpRegistry, mode: 'api', port: 0 });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;

  // initialize
  const initRes = await fetch(`http://127.0.0.1:${port}/api/v1/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
  });
  const initJson = await initRes.json();
  assert.equal(initJson.result.protocolVersion, '2024-11-05');
  assert.equal(initJson.result.serverInfo.name, 'nandi-mcp-server');

  // tools/list
  const listRes = await fetch(`http://127.0.0.1:${port}/api/v1/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  });
  const listJson = await listRes.json();
  assert.ok(listJson.result.tools.length >= 3);

  // tools/call
  const callRes = await fetch(`http://127.0.0.1:${port}/api/v1/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'get_donor_by_id',
        arguments: { id: 'DNR-1' }
      }
    })
  });
  const callJson = await callRes.json();
  assert.ok(callJson.result.content[0].text.includes('Dr. Vikram Sarabhai'));
  console.log('  ✅ JSON-RPC 2.0 protocol verified (initialize, tools/list, tools/call).');

  // =========================================================================
  // 4. Server-Sent Events (SSE) Route
  // =========================================================================
  console.log('\n▶ [4/4] Testing Live HTTP /api/v1/mcp/sse Discovery Route...');
  const sseRes = await fetch(`http://127.0.0.1:${port}/api/v1/mcp/sse`);
  assert.equal(sseRes.status, 200);
  assert.ok(sseRes.headers.get('content-type')?.includes('text/event-stream'));
  const reader = sseRes.body!.getReader();
  const chunk = await reader.read();
  const sseText = new TextDecoder().decode(chunk.value);
  assert.ok(sseText.includes('event: endpoint'));
  assert.ok(sseText.includes('/api/v1/mcp'));
  await reader.cancel();

  server.closeAllConnections?.();
  server.close();
  db.close();

  console.log('  ✅ SSE stream endpoint active and broadcasting MCP RPC entrypoint.');
  console.log('\n🎉 ALL MODEL CONTEXT PROTOCOL (MCP) AI SERVER TESTS PASSED!\n');
  process.exit(0);
}

runMcpServerTests().catch(err => {
  console.error('\n❌ MCP server test failed:', err);
  process.exit(1);
});
