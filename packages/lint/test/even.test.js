import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lint } from '../src/index.js';
import { replay } from '../src/capture-even.js';
import { launch } from '../src/browser.js';

const fixture = name => path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'even', name);
const found = result => result.findings.map(f => `${f.severity} ${f.rule}`);

let browser;
before(async () => {
  browser = await launch();
});
after(() => browser.close());

// The fixtures build their page at once, so a short settle is enough.
const run = name => lint(fixture(name), { device: 'even-g2', browser, settleMs: 500 });

test('a page within the limits passes', async () => {
  const result = await run('good.html');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.viewport, [576, 288]);
  assert.equal(result.metrics.containers, 3);
  assert.deepEqual(result.metrics.hostCalls, ['createStartUpPageContainer']);
});

// Each fixture breaks one rule and nothing else.
const cases = [
  ['too-many.html', ['error container/count', 'error container/count']],
  ['bounds.html', ['error container/bounds']],
  ['bounds-negative.html', ['error container/bounds']],
  ['image-size.html', ['error container/image-size']],
  ['name.html', ['error container/name']],
  ['capture-none.html', ['error input/event-capture']],
  ['capture-two.html', ['error input/event-capture']],
  ['capture-image-only.html', ['error input/event-capture']],
  ['menu.html', ['error menu/length', 'error menu/length']],
  ['menu-id.html', ['error menu/item-id', 'error menu/item-id']],
  ['text-color.html', ['error text/brightness']],
  ['sdk-refused.html', ['warn page/none', 'error menu/length']],
  ['sdk-refused-later.html', ['error menu/item-id', 'error text/brightness']],
  ['sdk-refused-zorder.html', ['error sdk/refused']],
  ['list.html', ['error list/length', 'error list/length', 'info input/many-choices']],
  ['list-korean.html', ['error list/length']],
  ['choices.html', ['info input/many-choices']],
  ['text.html', ['error text/length']],
  ['text-korean.html', ['error text/length']],
  ['update.html', ['error text/length']],
  ['update-korean.html', ['warn text/length']],
  ['none.html', ['warn page/none']],
  ['tap-typed.html', ['warn input/tap-form']],
  ['tap-text.html', ['warn input/tap-form']],
  ['tap-list-typed.html', ['warn input/tap-form']],
];
for (const [name, expected] of cases) {
  test(`${name} reports ${expected.join(', ')}`, async () => {
    assert.deepEqual(found(await run(name)), expected);
  });
}

test('findings carry the fact from the device profile', async () => {
  const [finding] = (await run('image-size.html')).findings;
  assert.equal(finding.basis, 'vendor');
  assert.equal(finding.grade, 'docs');
  assert.match(finding.source, /hub\.evenrealities\.com/);
  assert.deepEqual(finding.nodes, [{ selector: 'image "i2"', text: '400x200' }]);
});

test('isEventCapture on an image container is not counted', async () => {
  assert.deepEqual((await run('capture-image.html')).findings, []);
});

test('a page with no capturing container says menu selections still arrive', async () => {
  const [finding] = (await run('capture-none.html')).findings;
  assert.match(finding.message, /no target/);
  assert.match(finding.message, /menu selections still arrive/);
});

test('menu findings name the items and cite the contextual menu page', async () => {
  const [count, names] = (await run('menu.html')).findings;
  assert.match(count.message, /11 items\. An app adds 10 at most/);
  assert.match(count.source, /docs\/build\/contextual-menu$/);
  assert.deepEqual(names.nodes, [{ selector: '33 bytes', text: '가나다라마바사아자차카' }]);
  const [invalid, repeated] = (await run('menu-id.html')).findings;
  assert.deepEqual(
    invalid.nodes.map(n => n.text),
    ['itemID 0', 'itemID 1.5', 'itemID 4294967296'],
  );
  assert.deepEqual(repeated.nodes, [{ selector: 'menu item "Again"', text: 'itemID 7' }]);
});

test('textColor is checked on new containers and on updates', async () => {
  const [finding] = (await run('text-color.html')).findings;
  assert.deepEqual(finding.nodes, [
    { selector: 'text "t1"', text: 'textColor 5' },
    { selector: 'text "t4"', text: 'textColor "2"' },
    { selector: 'text "t2"', text: 'textColor -1' },
    { selector: 'text "t3"', text: 'textColor null' },
  ]);
  assert.match(finding.source, /docs\/build\/display$/);
});

test('a call the SDK refused is reported from its console error', async () => {
  const [none, menu] = (await run('sdk-refused.html')).findings;
  assert.match(none.message, /No glasses page reached the host.*The SDK logged TOO_MANY_MENU_ITEMS/);
  assert.match(menu.message, /menuObject has 11 menuItems/);
});

test('the menu follows the last page: a rebuild without menuObject clears it', () => {
  const bad = { menuObject: { menuItems: [{ itemName: 'a', itemID: 0 }] } };
  assert.deepEqual(replay([{ method: 'createStartUpPageContainer', data: bad }]).menu, [{ name: 'a', id: 0 }]);
  assert.equal(replay([{ method: 'createStartUpPageContainer', data: bad }, { method: 'rebuildPageContainer', data: {} }]).menu, null);
});

test('the page checked is the last one the app built', async () => {
  const result = await run('rebuild.html');
  assert.deepEqual(result.findings, []);
  assert.equal(result.metrics.pagesCreated, 2);
});

test('text updates replace the content of the container they name', () => {
  const page = { textObject: [{ containerID: 1, containerName: 'a', content: 'one' }] };
  const { containers, updates } = replay([
    { method: 'createStartUpPageContainer', data: page },
    { method: 'textContainerUpgrade', data: { containerID: 1, content: 'two' } },
  ]);
  assert.equal(containers[0].content, 'two');
  assert.equal(containers[0].createdChars, 3);
  assert.equal(updates.length, 1);
});

test('an app that answers the tap the host sends passes', async () => {
  const result = await run('tap-good.html');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.metrics.taps.answers, { device: true });
});

test('an app that ignores the first event it gets is not reported', async () => {
  const result = await run('tap-warmup.html');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.metrics.taps.answers, { device: false, typed: false, text: false });
});

test('a tap answered after a network round trip and a timer counts', async () => {
  assert.deepEqual(found(await run('tap-fetch-typed.html')), ['warn input/tap-form']);
});

test('a clock that updates every second is not taken for an answer', async () => {
  const result = await run('tap-clock.html');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.metrics.taps.answers, { device: false, typed: false, text: false });
});

test('a page with no event listener is not tapped', async () => {
  const result = await run('good.html');
  assert.equal(result.metrics.taps, null);
});

test('tap findings cite their record', async () => {
  const [finding] = (await run('tap-typed.html')).findings;
  assert.equal(finding.basis, 'record');
  assert.equal(finding.grade, 'simulator');
  assert.match(finding.source, /data\/records\/even-g2\/tap-has-no-event-type\.json$/);
});

test('taps can be turned off', async () => {
  const result = await lint(fixture('tap-typed.html'), { device: 'even-g2', browser, taps: false });
  assert.deepEqual(result.findings, []);
});
