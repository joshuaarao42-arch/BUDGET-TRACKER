process.env.TZ = 'Asia/Manila';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Loads script.js with a minimal stand-in for the browser page.
function loadScript() {
  const elements = {};
  const el = () => ({ addEventListener() {}, classList: { add() {}, remove() {} }, style: {}, innerHTML: '' });
  const context = vm.createContext({
    console, localStorage: { getItem: () => null },
    document: {
      addEventListener() {}, createElement: el, head: { appendChild() {} },
      getElementById: id => (elements[id] ??= el())
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8'), context);
  return { context, elements };
}

const at = (context, iso, offset) => context.getMonthKey(offset, vm.runInContext(`new Date('${iso}')`, context));

test('last month is correct on the 31st', () => {
  const { context } = loadScript();
  assert.equal(at(context, '2026-03-31T14:00:00+08:00', -1), '2026-02');
  assert.equal(at(context, '2026-01-31T14:00:00+08:00', -1), '2025-12');
});

test('early morning uses the local month and day, not UTC', () => {
  const { context } = loadScript();
  assert.equal(at(context, '2026-01-01T07:00:00+08:00', 0), '2026-01');
  assert.equal(context.toLocalDateString(new Date('2026-01-01T07:00:00+08:00')), '2026-01-01');
});
