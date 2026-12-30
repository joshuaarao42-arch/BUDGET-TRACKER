const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Runs the Netlify function against Netlify's own local Blobs server.
let handleRequest, blobsServer, dir;
const context = { ip: '203.0.113.7', deploy: { context: 'production' } };

const send = async (method, url, { body, token, headers } = {}) => handleRequest(new Request(`https://vault.test${url}`, {
  method,
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
}), context);

const register = async username =>
  (await (await send('POST', '/api/auth/register', { body: { username, password: 'test-pass-1' } })).json()).token;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-blobs-'));
  const { BlobsServer } = await import('@netlify/blobs/server');
  blobsServer = new BlobsServer({ directory: dir, token: 'local', logger: () => {} });
  const { port } = await blobsServer.start();
  const url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: url, uncachedEdgeURL: url, siteID: 'local-site', deployID: '6527dfab35be400008332a1d', token: 'local', primaryRegion: 'us-east-1'
  })).toString('base64');
  ({ handleRequest } = await import('../netlify/handler.mjs'));
});

test.after(async () => {
  await blobsServer?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a missing JWT_SECRET is reported instead of crashing', async () => {
  delete process.env.JWT_SECRET;
  const res = await send('GET', '/api/health');
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /JWT_SECRET/);
  process.env.JWT_SECRET = 'test-only-secret';
});

test('accounts can be created once and used to log in', async () => {
  assert.ok(await register('Joña Cruz'));
  const login = await send('POST', '/api/auth/login', { body: { username: 'JOÑA cruz', password: 'test-pass-1' } });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.username, 'Joña Cruz');
  assert.equal((await send('POST', '/api/auth/login', { body: { username: 'joña cruz', password: 'wrong-pass' } })).status, 401);
  assert.equal((await send('POST', '/api/auth/register', { body: { username: 'JOÑA CRUZ', password: 'test-pass-1' } })).status, 409);
});

test('saves made at the same time are all kept, in order, and private to their owner', async () => {
  const token = await register('owner');
  const other = await register('someone-else');
  const add = n => send('POST', '/api/transactions', { token, body: { type: 'expense', amount: n, description: `#${n}`, category: 'food', date: '2026-12-30' } });
  const saved = await Promise.all((await Promise.all([1, 2, 3, 4, 5, 6].map(add))).map(r => r.json()));
  const listed = await (await send('GET', '/api/transactions', { token })).json();
  assert.equal(listed.length, 6);
  assert.deepEqual(listed.map(t => t.id), saved.map(t => t.id).sort((a, b) => a - b));
  assert.ok(listed.every(t => Number.isSafeInteger(t.id)));

  assert.deepEqual(await (await send('GET', '/api/transactions', { token: other })).json(), []);
  assert.equal((await send('DELETE', `/api/transactions/${saved[0].id}`, { token: other })).status, 404);
  assert.equal((await send('DELETE', `/api/transactions/${saved[0].id}`, { token })).status, 204);
  assert.equal((await send('DELETE', `/api/transactions/${saved[0].id}`, { token })).status, 404);
  assert.equal((await (await send('GET', '/api/transactions', { token })).json()).length, 5);
});

test('goals can be updated and deleted', async () => {
  const token = await register('saver');
  const goal = await (await send('POST', '/api/goals', { token, body: { name: 'Bike', target: 100 } })).json();
  const updated = await (await send('PUT', `/api/goals/${goal.id}`, { token, body: { current: 25 } })).json();
  assert.deepEqual(updated, { ...goal, current: 25 });
  assert.deepEqual(await (await send('GET', '/api/goals', { token })).json(), [updated]);
  assert.equal((await send('PUT', `/api/goals/${goal.id}`, { token, body: { target: -1 } })).status, 400);
  assert.equal((await send('DELETE', `/api/goals/${goal.id}`, { token })).status, 204);
  assert.equal((await send('PUT', `/api/goals/${goal.id}`, { token, body: { current: 1 } })).status, 404);
});

test('an update that lands in the middle of another one is not lost', async () => {
  const { getStore } = await import('@netlify/blobs');
  const { createBlobStore } = await import('../netlify/blob-store.mjs');
  const real = getStore({ name: 'race', consistency: 'strong' });
  const store = createBlobStore(() => real);
  const goal = await store.add('goals', 'u1', { name: 'Bike', current: 0 });

  let interrupted = false;
  const slow = createBlobStore(() => ({
    getWithMetadata: async (...args) => {
      const entry = await real.getWithMetadata(...args);
      if (!interrupted) {
        interrupted = true;
        await store.update('goals', 'u1', goal.id, { name: 'New bike' });
      }
      return entry;
    },
    setJSON: (...args) => real.setJSON(...args)
  }));
  await slow.update('goals', 'u1', goal.id, { current: 25 });
  assert.deepEqual(await store.get('goals', 'u1', goal.id), { ...goal, name: 'New bike', current: 25 });
});

test('deploy previews do not share accounts with the live site', async () => {
  // A separate copy, because each deploy runs its own functions.
  const preview = await import('../netlify/handler.mjs?preview');
  const register = (handler, where) => handler(new Request('https://vault.test/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'previewer', password: 'test-pass-1' })
  }), { ip: '203.0.113.8', deploy: { context: where } });
  assert.equal((await register(handleRequest, 'production')).status, 201);
  assert.equal((await register(preview.handleRequest, 'deploy-preview')).status, 201);
  assert.equal((await register(handleRequest, 'production')).status, 409);
});

test('bad requests get a JSON error', async () => {
  assert.equal((await send('GET', '/api/goals')).status, 401);
  const res = await send('POST', '/api/auth/login', { body: '{broken' });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'Invalid request' });
});

test('a visitor cannot dodge the login limit by faking their address', async () => {
  const statuses = [];
  for (let i = 0; i < 12; i++) {
    const res = await send('POST', '/api/auth/login', { body: { username: 'nobody', password: 'x' }, headers: { 'X-Forwarded-For': `10.0.0.${i}` } });
    statuses.push(res.status);
  }
  assert.equal(statuses.at(-1), 429);
});
