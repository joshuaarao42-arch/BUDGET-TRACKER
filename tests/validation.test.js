const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let server, base, dir;

// Runs the real server from a temporary copy so tests never touch data.json.
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  for (const f of ['server.js', 'app.js', 'auth.js', 'db.js', 'index.html', 'script.js', 'style.css']) {
    fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], {
    cwd: dir, env: { ...process.env, PORT: String(port), JWT_SECRET: 'test-only-secret' }, stdio: 'ignore'
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* still starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

test.after(() => {
  server?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

let token;
const send = (method, url, body) => fetch(base + url, {
  method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body)
});

test('login rejects missing or non-text credentials with 400', async () => {
  const res = await send('POST', '/api/auth/register', { username: 'tester', password: 'test-pass-1' });
  token = (await res.json()).token;
  assert.equal((await send('POST', '/api/auth/login', { username: 5, password: 'x' })).status, 400);
  assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST' })).status, 400);
  assert.equal((await send('POST', '/api/auth/login', { username: 'tester', password: 'test-pass-1' })).status, 200);
});

test('goal updates are validated and bad ones change nothing', async () => {
  const goal = await (await send('POST', '/api/goals', { name: 'Bike', target: 100, date: '' })).json();
  for (const bad of [{ name: 5 }, { target: 'abc' }, { target: -1 }, { current: -50 }, { color: 'red;' }, { date: 'soon' }]) {
    assert.equal((await send('PUT', `/api/goals/${goal.id}`, bad)).status, 400, JSON.stringify(bad));
  }
  const updated = await (await send('PUT', `/api/goals/${goal.id}`, { current: 25 })).json();
  assert.deepEqual(updated, { ...goal, current: 25 });
});

test('transactions need a real date and a finite amount', async () => {
  const ok = { type: 'expense', amount: 5, description: 'Lunch', category: 'food', date: '2026-02-28' };
  assert.equal((await send('POST', '/api/transactions', ok)).status, 201);
  for (const date of ['not-a-date', '2026-02-30', '']) {
    assert.equal((await send('POST', '/api/transactions', { ...ok, date })).status, 400, date);
  }
});
