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

test('private project files are not served', async () => {
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ users: [{ passwordHash: 'SECRET_HASH' }], transactions: [], goals: [] }));
  for (const file of ['data.json', 'server.js', 'app.js', 'auth.js', 'db.js', 'package.json']) {
    const body = await (await fetch(`${base}/${file}`)).text();
    assert.ok(!body.includes('SECRET_HASH') && !body.includes('require('), `${file} is exposed`);
  }
});

test('the app files are still served', async () => {
  for (const [file, type] of [['', 'html'], ['index.html', 'html'], ['style.css', 'css'], ['script.js', 'javascript']]) {
    const res = await fetch(`${base}/${file}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), new RegExp(type));
  }
});
