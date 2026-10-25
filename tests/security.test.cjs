const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const manifest = require('../package.json');

function atLeast(version, minimum) {
  const actual = version.split('.').map(Number);
  const floor = minimum.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (actual[i] !== floor[i]) return actual[i] > floor[i];
  }
  return true;
}

test('Node runtime includes the October 2026 security fixes', () => {
  assert.equal(process.versions.node.split('.')[0], '24', 'Use the Node version in .nvmrc');
  assert.ok(atLeast(process.versions.node, '24.22.1'));
  assert.equal(manifest.engines.node, '24.x');
});

test('Next and its image decoder include the October security patches', () => {
  const next = require('next/package.json');
  const fromNext = createRequire(require.resolve('next/package.json'));
  assert.ok(atLeast(next.version, '16.4.1'));
  const lock = require('../package-lock.json');
  assert.equal(lock.packages['node_modules/eslint-config-next'].version, next.version);
  assert.ok(atLeast(fromNext('sharp').versions.sharp, '0.35.5'));
});

test('React packages stay aligned and Axios includes current security fixes', () => {
  const react = require('react/package.json').version;
  assert.equal(require('react-dom/package.json').version, react);
  assert.ok(atLeast(react, '19.2.9'));
  assert.ok(atLeast(require('axios/package.json').version, '1.20.0'));
});
