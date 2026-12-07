import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { lintManifest, loadDevice } from '../src/index.js';
import { checkManifest } from '../src/manifest.js';

const fixture = name => path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'manifest', name);
const found = name => lintManifest(fixture(name)).findings.map(f => `${f.severity} ${f.rule}`);

test('a manifest within the store rules passes', () => {
  assert.deepEqual(found('good.json'), []);
});

const cases = [
  // No source states a floor now, so an old min_sdk_version is not a finding.
  ['old-sdk.json', []],
  ['no-sdk.json', ['error manifest/min-sdk']],
  ['even-name.json', ['warn manifest/name']],
  ['no-whitelist.json', ['warn manifest/network-whitelist']],
];
for (const [name, expected] of cases) {
  test(`${name} reports ${expected.join(', ')}`, () => assert.deepEqual(found(name), expected));
}

test('manifest findings cite the store rule in the profile', () => {
  const [finding] = lintManifest(fixture('no-sdk.json')).findings;
  assert.equal(finding.basis, 'vendor');
  assert.equal(finding.grade, 'docs');
  assert.match(finding.source, /app-submission/);
  assert.match(finding.message, /requires it/);
});

const good = JSON.parse(readFileSync(fixture('good.json'), 'utf8'));
const even = loadDevice('even-g2');

test('min_sdk_version must be an x.y.z version, and no floor runs while it is unknown', () => {
  const sdk = v => checkManifest({ ...good, min_sdk_version: v }, even).map(f => `${f.severity} ${f.rule}`);
  assert.equal(even.store.minSdkVersion.grade, 'unknown');
  for (const v of ['0.0.1', '0.0.10', '0.0.14', '1.0.0']) assert.deepEqual(sdk(v), [], v);
  for (const v of ['', 'v0.0.14', '0.0']) assert.deepEqual(sdk(v), ['warn manifest/min-sdk'], v);
  for (const v of [14, true, ['0.0.16']]) assert.deepEqual(sdk(v), ['error manifest/min-sdk'], String(v));
  assert.deepEqual(sdk(null), ['error manifest/min-sdk']);
});

const floor = { value: '0.0.14', grade: 'docs', source: 'https://example.com/floor', checked: '2026-01-01' };
const unknown = { value: null, grade: 'unknown', checked: '2026-01-01' };
const withStore = store => ({ ...even, store: { ...even.store, ...store } });
const check = (device, v) => checkManifest({ ...good, min_sdk_version: v }, device);
const results = (device, v) => check(device, v).map(f => `${f.severity} ${f.rule}`);

test('a stated floor is compared as semver and cited', () => {
  const device = withStore({ minSdkVersion: floor });
  for (const v of ['0.0.10', '0.0.13', '0.0.14-rc.1']) assert.deepEqual(results(device, v), ['error manifest/min-sdk'], v);
  for (const v of ['0.0.14', '0.0.14+build.1', '0.0.15-rc.1', '0.1.0', '1.0.0']) assert.deepEqual(results(device, v), [], v);
  for (const v of ['', 'v0.0.14', '0.0', '00.0.14', '0.0.014', '0.0.14-rc.01', '0.0.14-rc..1', '0.0.14+']) {
    assert.deepEqual(results(device, v), ['warn manifest/min-sdk'], v);
  }
  for (const v of ['0.0.15-0', '0.0.15-rc-1', '0.0.15-0a', '0.0.14+001']) assert.deepEqual(results(device, v), [], v);
  assert.equal(check(device, '0.0.10')[0].source, floor.source);
});

test('a profile with a floor but no minSdkVersionRequired still requires the field', () => {
  const device = withStore({ minSdkVersion: floor, minSdkVersionRequired: undefined });
  assert.deepEqual(results(device, undefined), ['error manifest/min-sdk']);
  assert.equal(check(device, null)[0].source, floor.source);
});

test('versions compare beyond the safe integer range', () => {
  const big = withStore({ minSdkVersion: { ...floor, value: '0.0.9007199254740993' } });
  assert.deepEqual(results(big, '0.0.9007199254740992'), ['error manifest/min-sdk']);
  assert.deepEqual(results(big, '0.0.9007199254740993'), []);
  const rc = withStore({ minSdkVersion: { ...floor, value: '0.0.14-rc.9007199254740993' } });
  assert.deepEqual(results(rc, '0.0.14-rc.9007199254740992'), ['error manifest/min-sdk']);
  assert.deepEqual(results(rc, '0.0.14-rc.9007199254740993'), []);
});

test('a prerelease floor follows semver precedence', () => {
  const device = withStore({ minSdkVersion: { ...floor, value: '0.0.14-rc.1' } });
  for (const v of ['0.0.13', '0.0.14-alpha', '0.0.14-rc.0', '0.0.14-rc']) assert.deepEqual(results(device, v), ['error manifest/min-sdk'], v);
  for (const v of ['0.0.14-rc.1', '0.0.14-rc.2', '0.0.14-rc.10', '0.0.14-rc.1.1', '0.0.14', '0.0.15-alpha']) assert.deepEqual(results(device, v), [], v);
});

test('a profile that says the field is optional reports no missing field, but still checks a stated floor', () => {
  const optional = { value: false, grade: 'docs', source: 'https://example.com/optional', checked: '2026-01-01' };
  const device = withStore({ minSdkVersion: floor, minSdkVersionRequired: optional });
  for (const v of [undefined, null]) assert.deepEqual(results(device, v), [], String(v));
  assert.deepEqual(results(device, '0.0.10'), ['error manifest/min-sdk']);
  assert.deepEqual(results(device, 14), ['error manifest/min-sdk']);
  const optionalOnly = withStore({ minSdkVersionRequired: optional });
  assert.deepEqual(results(optionalOnly, undefined), []);
  assert.deepEqual(results(optionalOnly, '0.0.1'), []);
  assert.deepEqual(results(optionalOnly, 14), ['error manifest/min-sdk']);
  assert.deepEqual(results(optionalOnly, 'bad'), ['warn manifest/min-sdk']);
});

test('no min_sdk_version rule runs when nothing about it is known', () => {
  for (const store of [{ minSdkVersion: unknown, minSdkVersionRequired: undefined }, { minSdkVersion: unknown, minSdkVersionRequired: unknown }]) {
    const device = withStore(store);
    for (const v of [undefined, null, 14, '', '0.0.1']) assert.deepEqual(results(device, v), [], String(v));
  }
});

test('every network permission needs a whitelist', () => {
  const permissions = [good.permissions[0], { name: 'network', desc: 'Fetches more.' }];
  const findings = checkManifest({ ...good, permissions }, even);
  assert.deepEqual(findings.map(f => f.rule), ['manifest/network-whitelist']);
  assert.match(findings[0].message, /^permissions\[1\]/);
});

test('a manifest is only checked for a device with store rules', () => {
  assert.throws(() => lintManifest(fixture('good.json'), { device: 'mrbd' }), /Even Hub/);
});
