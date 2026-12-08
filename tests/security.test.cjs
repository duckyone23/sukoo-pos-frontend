/* eslint-disable @typescript-eslint/no-require-imports -- Node's CommonJS runner checks installed package resolution. */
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

test('Next and its image decoder stay on patched versions', () => {
  const next = require('next/package.json');
  const fromNext = createRequire(require.resolve('next/package.json'));
  assert.ok(atLeast(next.version, '16.5.1'));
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

test('Axios resolves a follow-redirects version patched for GHSA-mrwp-f3q8-3g9p', () => {
  const fromAxios = createRequire(require.resolve('axios/package.json'));
  const redirects = fromAxios('follow-redirects/package.json');
  assert.ok(atLeast(redirects.version, '1.16.2'));
});

test('ESLint and TypeScript ESLint resolve the patched dev dependencies', () => {
  const fromEslint = createRequire(require.resolve('eslint/package.json'));
  const fromTypeScriptEstree = createRequire(require.resolve('@typescript-eslint/typescript-estree'));
  assert.ok(atLeast(fromEslint('cross-spawn/package.json').version, '7.1.1'));
  assert.ok(atLeast(fromTypeScriptEstree('minimatch/package.json').version, '11.0.8'));
});
