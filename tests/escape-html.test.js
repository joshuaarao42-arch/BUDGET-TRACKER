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

const EVIL = '<img src=x onerror=alert(1)>';

test('goal names and colors cannot inject HTML', () => {
  const { context } = loadScript();
  const html = context.createGoalCard({ id: 1, name: EVIL, target: 100, current: 10, color: '"><script>alert(1)</script>' });
  assert.ok(!html.includes('<img') && !html.includes('<script'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('transaction text cannot inject HTML', () => {
  const { context, elements } = loadScript();
  vm.runInContext(`transactions = [{ id: 1, type: 'expense', amount: 5, description: '${EVIL}', category: '${EVIL}', date: '2026-01-02' }]`, context);
  context.renderRecentTransactions();
  elements['search-transactions'] = { value: '' };
  elements['filter-category'] = { value: '' };
  context.renderTransactionsTable();
  for (const id of ['recent-transactions', 'transactions-table-body']) {
    assert.ok(elements[id].innerHTML.includes('&lt;img'), id);
    assert.ok(!elements[id].innerHTML.includes('<img'), id);
  }
});

test('ordinary text is unchanged', () => {
  const { context } = loadScript();
  assert.ok(context.createGoalCard({ id: 1, name: 'New bike', target: 100, current: 10, color: '#10b981' }).includes('New bike'));
});
