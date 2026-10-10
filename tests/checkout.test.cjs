const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const ts = require('typescript');

const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const guardModule = { exports: {} };
vm.runInNewContext(compile(fs.readFileSync('app/lib/checkoutGuard.ts', 'utf8')), {
  exports: guardModule.exports, crypto: webcrypto,
});
const { CheckoutGuard } = guardModule.exports;
const file = ts.createSourceFile('PaymentBar.tsx', fs.readFileSync('app/components/PaymentBar.tsx', 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const functions = {};
function walk(node) {
  if (ts.isVariableDeclaration(node) && ['pay', 'reprintLast'].includes(node.name.getText(file))) {
    functions[node.name.getText(file)] = node.initializer.getText(file);
  }
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'getApiErrorStatus') {
    functions.getApiErrorStatus = node.getText(file);
  }
  ts.forEachChild(node, walk);
}
walk(file);

function harness({ failPrint = false, failLaunch = false, emptyReceipt = false, timeoutOnce = false, storageError = false, rejectOnce = false } = {}) {
  const guard = new CheckoutGuard();
  const state = { posts: [], saved: new Map(), clears: 0, prints: 0, alerts: [], preview: null, order: [] };
  const values = new Map();
  const sandbox = {
    items: [{ product_id: 1, qty: 1, price: 169000 }],
    enableLoyalty: false, customerPhone: '', customerName: '', processing: false, printing: false,
    api: { post: async (url, payload) => {
      if (url === '/transactions/') {
        state.posts.push(payload); state.order.push('save');
        if (rejectOnce && state.posts.length === 1) throw { response: { status: 400 } };
        const id = state.saved.get(payload.request_id) || state.saved.size + 1;
        state.saved.set(payload.request_id, id);
        if (timeoutOnce && state.posts.length === 1) throw new Error('Response lost after commit');
        return { data: { id } };
      }
      state.prints++; state.order.push('receipt');
      if (failPrint) throw new Error('Receipt network failure');
      return { data: { receipt: emptyReceipt ? '' : 'TEST RECEIPT' } };
    } },
    beginPayment: signature => guard.begin(signature), finishPayment: () => guard.finish(), rejectPayment: () => guard.reject(),
    clear: () => { guard.confirm(); state.clears++; state.order.push('clear'); },
    localStorage: { setItem: (key, value) => { if (storageError) throw new Error('Storage blocked'); values.set(key, value); },
      getItem: key => values.get(key) },
    handleAutoPrint: async () => { state.order.push('launch'); if (failLaunch) throw new Error('Printer unavailable'); },
    setPreviewReceipt: value => { state.preview = value; },
    setCustomerPhone: () => {}, setCustomerName: () => {}, setCustomerPoints: () => {},
    setEnableLoyalty: () => {}, setConfirmMethod: () => {}, setSuccess: () => {}, setTimeout: () => {},
    alert: value => state.alerts.push(value), getApiErrorMessage: (_, fallback) => fallback,
    console: { error: () => {} },
  };
  vm.runInNewContext(compile(`${functions.getApiErrorStatus}\nconst pay = ${functions.pay}; const reprintLast = ${functions.reprintLast}; this.pay = pay; this.reprintLast = reprintLast;`), sandbox);
  return { ...sandbox, state, guard };
}

test('committed sale stays successful and cart clears when receipt fails or is empty', async () => {
  for (const options of [{ failPrint: true }, { emptyReceipt: true }]) {
    const h = harness(options);
    assert.equal(await h.pay('cash'), true);
    assert.equal(h.state.clears, 1);
    assert.deepEqual(h.state.order, ['save', 'clear', 'receipt']);
    assert.match(h.state.alerts[0], /berhasil tersimpan/);
    assert.equal(await h.pay('cash'), false); // stale handler cannot resubmit paid cart
    assert.equal(h.state.posts.length, 1);
  }
});

test('simultaneous payment calls create one request, including redeem', async () => {
  for (const method of ['cash', 'qris', 'redeem']) {
    const h = harness();
    await Promise.all([h.pay(method, 10), h.pay(method, 10)]);
    assert.equal(h.state.posts.length, 1);
    assert.equal(h.state.saved.size, 1);
  }
});

test('lost response retries same key without creating another payment', async () => {
  const h = harness({ timeoutOnce: true });
  assert.equal(await h.pay('cash'), false);
  assert.equal(h.state.clears, 0);
  assert.equal(await h.pay('cash'), true);
  assert.equal(h.state.posts[0].request_id, h.state.posts[1].request_id);
  assert.equal(h.state.saved.size, 1);
  assert.equal(h.state.clears, 1);
});

test('clear precedes external printer launch and reprint never creates a transaction', async () => {
  const h = harness();
  await h.pay('cash');
  assert.deepEqual(h.state.order, ['save', 'clear', 'receipt', 'launch']);
  await h.reprintLast();
  assert.equal(h.state.posts.length, 1);
  assert.equal(h.state.prints, 2);
});

test('blocked browser storage does not turn a committed transaction into failure', async () => {
  const h = harness({ storageError: true });
  assert.equal(await h.pay('qris'), true);
  assert.equal(h.state.clears, 1);
});

test('shared guard permits a new identical order only after cart changes', () => {
  const guard = new CheckoutGuard();
  const first = guard.begin('same-order');
  assert.equal(guard.begin('same-order'), null);
  guard.confirm(); guard.finish();
  assert.equal(guard.begin('same-order'), null);
  guard.cartChanged();
  assert.notEqual(guard.begin('same-order'), first);
});

test('uncertain payment cannot be retried using another method and a fresh key', async () => {
  const h = harness({ timeoutOnce: true });
  await h.pay('cash');
  assert.equal(await h.pay('qris'), false);
  assert.equal(h.state.posts.length, 1);
  assert.equal(await h.pay('cash'), true);
  assert.equal(h.state.saved.size, 1);
});

test('definite server rejection allows changing payment method', async () => {
  const h = harness({ rejectOnce: true });
  assert.equal(await h.pay('cash'), false);
  assert.equal(h.state.saved.size, 0);
  assert.equal(await h.pay('qris'), true);
  assert.notEqual(h.state.posts[0].request_id, h.state.posts[1].request_id);
  assert.equal(h.state.saved.size, 1);
});

test('external printer failure never turns success into another payment', async () => {
  const h = harness({ failLaunch: true });
  assert.equal(await h.pay('cash'), true);
  assert.equal(h.state.clears, 1);
  assert.match(h.state.alerts[0], /tidak perlu bayar ulang/);
  assert.equal(await h.pay('cash'), false);
  assert.equal(h.state.posts.length, 1);
});
