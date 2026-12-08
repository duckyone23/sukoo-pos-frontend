/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner and VM fixtures use CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
function load(path, extras = {}) {
  const exports = {};
  vm.runInNewContext(compile(fs.readFileSync(path, 'utf8')), { exports, require, ...extras });
  return exports;
}
const source = 'app/lib/receiptShare.ts';
const print = load(source);
const Preview = load('app/components/ReceiptPreview.tsx').default;
const receipt = '  SUKOO COFFEE\nCustomer: Dini & Café #9\n1 x Kopi\nTOTAL Rp20.000\n';

test('RawBT intent sends the receipt as data, without print?text= wrapper', () => {
  const url = print.buildRawBtIntentUrl(receipt);
  assert.ok(url.startsWith('intent:'));
  assert.ok(url.endsWith('#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;'));
  assert.equal(decodeURIComponent(url.slice(7, url.indexOf('#Intent;'))), receipt);
  assert.ok(!url.includes('print?text='));
  assert.equal(print.buildRawBtSchemeUrl(receipt), `rawbt:${encodeURIComponent(receipt)}`);
});

test('customer text cannot inject RawBT intent metadata', () => {
  const input = 'Customer #Intent;scheme=evil;end; ?text=100% & ☕\r\n';
  const url = print.buildRawBtIntentUrl(input);
  assert.equal(url.split('#Intent;').length, 2);
  assert.equal(decodeURIComponent(url.slice(7, url.indexOf('#Intent;'))), input);
});

test('Mobile Print Util follows documented ESC/POS tags and preserves line spacing', () => {
  const url = print.buildMobilePrintUtilUrl('  SUKOO\r\nTotal: Rp20.000\n');
  assert.equal(url, 'com.samathosoft.webprint://#escps##sl#%20%20SUKOO#lf#Total%3A%20Rp20.000#lf##lf##lf#');
});

test('Mobile Print Util cannot receive control codes or injected printer tags', () => {
  const url = decodeURIComponent(print.buildMobilePrintUtilUrl('Café #cut#\x1b@\t\nThanks'));
  assert.ok(!url.includes('#cut#'));
  assert.ok(!/[\x00-\x1f]/.test(url));
  assert.ok(url.includes('Cafe cut@#lf#Thanks'));
});

test('opening apps never starts a timed App Store redirect', () => {
  const window = { location: { href: '' }, navigator: {}, setTimeout() { throw new Error('No timed redirect allowed'); } };
  const mod = load(source, { window });
  mod.printReceiptViaMobilePrintUtil(receipt);
  assert.equal(window.location.href, print.buildMobilePrintUtilUrl(receipt));
  mod.openRawBtIntent(receipt);
  assert.equal(window.location.href, print.buildRawBtIntentUrl(receipt));
});

test('device detection covers iPhone, Android, touch iPad and server rendering', () => {
  for (const [navigator, ios, android] of [
    [{ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }, true, false],
    [{ userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0.0.0' }, false, true],
    [{ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }, true, false],
    [{ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 }, false, false],
  ]) {
    const mod = load(source, { window: { navigator } });
    assert.equal(mod.isIosDevice(), ios);
    assert.equal(mod.isAndroidDevice(), android);
  }
  assert.equal(print.isIosDevice(), false);
  assert.equal(print.isAndroidDevice(), false);
});

test('automatic app launch only allowed with current browser activation', () => {
  assert.equal(print.hasActivePrintGesture(), false);
  for (const navigator of [{}, { userActivation: { isActive: false } }, { userActivation: { isActive: true } }]) {
    assert.equal(load(source, { window: { navigator } }).hasActivePrintGesture(), navigator.userActivation?.isActive === true);
  }
});

test('both mobile previews use native app links, not payment or async print buttons', () => {
  for (const platform of ['ios', 'android']) {
    const props = print.getReceiptPrinterLinks(receipt, platform);
    let calls = 0;
    const tree = Preview({ receipt, ...props, onClose() {}, onPrint() { calls++; } });
    const anchors = [];
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'a') anchors.push(node);
      React.Children.forEach(node.props?.children, walk);
    }
    walk(tree);
    const primary = anchors.find(a => a.props.href === props.printHref);
    assert.ok(primary);
    assert.equal(primary.props.onClick, undefined);
    assert.equal(primary.props.target, undefined); // same-tab native handoff
    assert.equal(calls, 0);
    const html = renderToStaticMarkup(tree);
    assert.ok(html.includes(platform === 'ios' ? 'com.samathosoft.webprint://' : 'intent:'));
    assert.ok(!html.includes('<form'));
    assert.ok(!html.includes('/transactions'));
    assert.ok(html.includes('type="button"'));
    assert.ok(html.includes('Instal aplikasi printer'));
  }
});

test('Android alternate scheme and manual store links are separate from receipt data', () => {
  const android = print.getReceiptPrinterLinks(receipt, 'android');
  assert.equal(android.alternatePrintHref, print.buildRawBtSchemeUrl(receipt));
  assert.equal(android.printerAppUrl, print.RAWBT_PLAY_STORE_URL);
  const ios = print.getReceiptPrinterLinks(receipt, 'ios');
  assert.equal(ios.printerAppUrl, print.MOBILE_PRINT_UTIL_APP_STORE_URL);
  assert.equal(ios.alternatePrintHref, undefined);
  assert.deepEqual(Object.keys(print.getReceiptPrinterLinks(receipt, 'desktop')), []);
});

test('PaymentBar does not force app launch after browser activation expires', async () => {
  const file = ts.createSourceFile('PaymentBar.tsx', fs.readFileSync('app/components/PaymentBar.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let fn;
  function walk(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'handleAutoPrint') fn = node.initializer.getText(file);
    ts.forEachChild(node, walk);
  }
  walk(file);
  assert.ok(fn);
  for (const active of [false, true]) {
    for (const ios of [false, true]) {
      const launches = [];
      const sandbox = { hasActivePrintGesture: () => active, isIosDevice: () => ios, isAndroidDevice: () => !ios,
        setPrinting() {}, openRawBtIntent: text => launches.push(['android', text]),
        printReceiptViaMobilePrintUtil: text => launches.push(['ios', text]), console, DOMException,
        alert() { throw new Error('Unexpected alert'); } };
      vm.runInNewContext(compile(`this.run = ${fn};`), sandbox);
      const result = sandbox.run(receipt);
      // If active, navigation happens synchronously, before awaiting anything.
      assert.equal(launches.length, active ? 1 : 0);
      await result;
      if (active) assert.deepEqual(launches[0], [ios ? 'ios' : 'android', receipt]);
    }
  }
});

test('local demo is disabled outside development and has no backend dependency', () => {
  const page = fs.readFileSync('app/print-demo/page.tsx', 'utf8');
  const demo = fs.readFileSync('app/print-demo/PrintDemo.tsx', 'utf8');
  assert.match(page, /process\.env\.NODE_ENV !== "development"\) notFound\(\)/);
  assert.ok(!/\bapi\.|\bfetch\(|localStorage|useCart/.test(demo));
  assert.ok(demo.includes('BUKAN PENJUALAN'));
});
