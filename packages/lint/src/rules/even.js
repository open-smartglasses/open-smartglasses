import { SNAP_DESIGN } from '../sources.js';
import { utf8Bytes, capturesInput } from '../capture-even.js';
import { loadRecord } from '../records.js';

const CHOICE_LIMIT = 7;
// The text update buffer, from the firmware analysis in the text-limits-in-bytes record.
const UPDATE_BYTES = 1999;
const BYTES_HINT = 'Text is counted in UTF-8 bytes: Korean, Japanese and Chinese characters take 3 each.';
const label = c => ({ selector: `${c.kind} "${c.name || c.id}"`, text: c.content ?? '' });
// Characters as Unicode code points, not UTF-16 units.
const chars = s => [...s].length;
const short = s => (s.length > 40 ? `${s.slice(0, 40)}…` : s);

// A finding backed by a compatibility record in data/records.
const fromRecord = (id, message) => {
  const record = loadRecord('even-g2', id);
  return { severity: 'warn', basis: 'record', message, source: record.url, grade: record.level };
};

// A finding backed by a fact in the device profile.
const vendor = (fact, message, nodes) => ({
  severity: 'error',
  basis: 'vendor',
  message,
  source: fact.source,
  grade: fact.grade,
  ...(nodes ? { nodes } : {}),
});

// Console errors the SDK logged when it refused a call before it reached the host.
const refused = (page, codes) => (page.sdkErrors ?? []).filter(e => codes.includes(e.code));
const refusals = (fact, errors) =>
  errors.map(e => vendor(fact, `The SDK refused a call before it reached the host: ${e.message} (${e.code})`));

// Only the Plugin experience is checked: the page the app builds from its web view. A Widget
// is declared in widget/layout.json and widget/manifest.json and has its own limits.
export const noPage = {
  id: 'page/none',
  run({ page }) {
    if (page.containers) return [];
    const codes = [...new Set((page.sdkErrors ?? []).map(e => e.code))];
    let message;
    if (codes.length) {
      message = `No glasses page reached the host, so none was checked. The SDK logged ${codes.join(', ')}: it refuses a call that breaks its checks before the call reaches the host.`;
    } else if (page.methods.length) {
      message = 'The app called the host but created no glasses page while loading. Nothing was checked.';
    } else {
      message =
        'The app made no Even Hub calls while loading, so it built no glasses page. Nothing was checked. An app that offers only a Widget may have no glasses page of its own; the lint does not check Widgets.';
    }
    return [{ severity: 'warn', basis: 'project', message }];
  },
};

export const containerCount = {
  id: 'container/count',
  run({ page, device }) {
    const findings = [];
    const images = page.containers.filter(c => c.kind === 'image');
    const others = page.containers.filter(c => c.kind !== 'image');
    const { imageContainers, otherContainers } = device.limits;
    if (images.length > imageContainers.value) {
      findings.push(vendor(imageContainers, `${images.length} image containers. A page holds ${imageContainers.value} at most.`));
    }
    if (others.length > otherContainers.value) {
      findings.push(
        vendor(otherContainers, `${others.length} text and list containers. A page holds ${otherContainers.value} at most.`),
      );
    }
    return findings;
  },
};

export const containerBounds = {
  id: 'container/bounds',
  run({ page, device }) {
    const fact = device.display.viewport;
    const [width, height] = fact.value;
    const fits = c =>
      [c.x, c.y, c.width, c.height].every(n => Number.isFinite(n) && n >= 0) && c.x + c.width <= width && c.y + c.height <= height;
    const out = page.containers.filter(c => !fits(c));
    if (!out.length) return [];
    return [
      vendor(
        fact,
        `${out.length} container(s) do not fit the ${width}x${height} display.`,
        out.map(c => ({ selector: `${c.kind} "${c.name || c.id}"`, text: `${c.x},${c.y} ${c.width}x${c.height}` })),
      ),
    ];
  },
};

export const imageSize = {
  id: 'container/image-size',
  run({ page, device }) {
    const fact = device.limits.imageSize;
    const [width, height] = fact.value;
    const big = page.containers.filter(c => c.kind === 'image' && (c.width > width || c.height > height));
    if (!big.length) return [];
    return [
      vendor(
        fact,
        `${big.length} image container(s) larger than ${width}x${height}.`,
        big.map(c => ({ selector: `image "${c.name || c.id}"`, text: `${c.width}x${c.height}` })),
      ),
    ];
  },
};

export const containerName = {
  id: 'container/name',
  run({ page, device }) {
    const fact = device.limits.containerNameChars;
    const long = page.containers.filter(c => c.name.length > fact.value);
    if (!long.length) return [];
    return [vendor(fact, `${long.length} container name(s) longer than ${fact.value} characters.`, long.map(label))];
  },
};

export const eventCapture = {
  id: 'input/event-capture',
  run({ page, device }) {
    const fact = device.input.eventContainers;
    const capturing = page.containers.filter(capturesInput);
    if (capturing.length === fact.value) return [];
    return [
      vendor(
        fact,
        capturing.length
          ? `${capturing.length} text or list containers capture events. Exactly one must.`
          : 'No text or list container captures events, so list and text input have no target: presses, double presses and scrolls are routed through the capturing container. Contextual menu selections still arrive.',
        capturing.map(label),
      ),
    ];
  },
};

const isMenuId = id => Number.isInteger(id) && id > 0 && id <= 0xffffffff;

export const menuLength = {
  id: 'menu/length',
  run({ page, device }) {
    const { menuItems, menuItemNameBytes } = device.limits;
    const findings = refusals(menuItems, refused(page, ['TOO_MANY_MENU_ITEMS', 'INVALID_MENU_ITEM_NAME']));
    const menu = page.menu ?? [];
    if (menu.length > menuItems.value) {
      findings.push(vendor(menuItems, `The contextual menu has ${menu.length} items. An app adds ${menuItems.value} at most.`));
    }
    const long = menu.filter(item => utf8Bytes(String(item.name)) > menuItemNameBytes.value);
    if (long.length) {
      findings.push(
        vendor(
          menuItemNameBytes,
          `${long.length} menu item name(s) longer than ${menuItemNameBytes.value} bytes. ${BYTES_HINT}`,
          long.map(item => ({ selector: `${utf8Bytes(String(item.name))} bytes`, text: short(String(item.name)) })),
        ),
      );
    }
    return findings;
  },
};

export const menuItemId = {
  id: 'menu/item-id',
  run({ page, device }) {
    const fact = device.limits.menuItems;
    const findings = refusals(fact, refused(page, ['INVALID_MENU_ITEM_ID', 'DUPLICATE_MENU_ITEM_ID']));
    const menu = page.menu ?? [];
    const node = item => ({ selector: `menu item "${short(String(item.name))}"`, text: `itemID ${JSON.stringify(item.id ?? null)}` });
    const invalid = menu.filter(item => !isMenuId(item.id));
    if (invalid.length) {
      findings.push(vendor(fact, `${invalid.length} menu item(s) without a valid itemID: a non-zero integer that fits in 32 bits.`, invalid.map(node)));
    }
    const seen = new Set();
    const repeated = menu.filter(item => isMenuId(item.id) && (seen.has(item.id) || !seen.add(item.id)));
    if (repeated.length) {
      findings.push(vendor(fact, `${repeated.length} menu item(s) reuse an itemID. Each must be unique.`, repeated.map(node)));
    }
    return findings;
  },
};

export const textBrightness = {
  id: 'text/brightness',
  run({ page, device }) {
    const fact = device.limits.textBrightness;
    const [min, max] = fact.value;
    const findings = refusals(fact, refused(page, ['INVALID_TEXT_BRIGHTNESS']));
    const bad = c => c.textColor !== undefined && !(Number.isInteger(c.textColor) && c.textColor >= min && c.textColor <= max);
    const created = (page.containers ?? []).filter(c => c.kind === 'text' && bad(c));
    const updates = page.updates.filter(bad);
    const nodes = [...created, ...updates].map(c => ({ selector: `text "${c.name || c.id}"`, text: `textColor ${JSON.stringify(c.textColor)}` }));
    if (nodes.length) {
      findings.push(
        vendor(
          fact,
          `${nodes.length} textColor value(s) that are not a whole number from ${min} to ${max}. textColor is text brightness. Leave it out to get the default on a new page, or to keep the current level on an update.`,
          nodes,
        ),
      );
    }
    return findings;
  },
};

export const listLength = {
  id: 'list/length',
  run({ page, device }) {
    const findings = [];
    const { listItems, listItemBytes } = device.limits;
    for (const list of page.containers.filter(c => c.kind === 'list')) {
      if (list.items.length > listItems.value) {
        findings.push(
          vendor(listItems, `List "${list.name}" has ${list.items.length} items. A list holds ${listItems.value} at most.`),
        );
      }
      const long = list.items.filter(item => utf8Bytes(item) > listItemBytes.value);
      if (long.length) {
        findings.push(
          vendor(
            listItemBytes,
            `${long.length} item(s) in list "${list.name}" are longer than ${listItemBytes.value} bytes. ${BYTES_HINT}`,
            long.map(item => ({ selector: `${utf8Bytes(item)} bytes`, text: short(item) })),
          ),
        );
      }
    }
    return findings;
  },
};

export const textLength = {
  id: 'text/length',
  run({ page, device }) {
    const findings = [];
    const { textBytes, textUpgradeChars } = device.limits;
    const created = page.containers.filter(c => c.kind === 'text' && c.createdBytes > textBytes.value);
    if (created.length) {
      findings.push(
        vendor(
          textBytes,
          `${created.length} text container(s) created with more than ${textBytes.value} bytes. ${BYTES_HINT}`,
          created.map(c => ({ selector: `text "${c.name || c.id}"`, text: `${c.createdBytes} bytes` })),
        ),
      );
    }
    const updates = page.updates.filter(u => chars(u.content) > textUpgradeChars.value);
    if (updates.length) {
      findings.push(
        vendor(
          textUpgradeChars,
          `${updates.length} text update(s) longer than ${textUpgradeChars.value} characters.`,
          updates.map(u => ({ selector: `text "${u.name || u.id}"`, text: `${chars(u.content)} characters` })),
        ),
      );
    }
    const wide = page.updates.filter(u => chars(u.content) <= textUpgradeChars.value && utf8Bytes(u.content) > UPDATE_BYTES);
    if (wide.length) {
      findings.push({
        ...fromRecord(
          'text-limits-in-bytes',
          `${wide.length} text update(s) longer than ${UPDATE_BYTES} bytes. A firmware analysis found that an update holds ${UPDATE_BYTES} bytes, not ${textUpgradeChars.value} characters. ${BYTES_HINT}`,
        ),
        nodes: wide.map(u => ({ selector: `text "${u.name || u.id}"`, text: `${utf8Bytes(u.content)} bytes` })),
      });
    }
    return findings;
  },
};

export const manyChoices = {
  id: 'input/many-choices',
  run({ page }) {
    return page.containers
      .filter(c => c.kind === 'list' && c.items.length > CHOICE_LIMIT)
      .map(list => ({
        severity: 'info',
        basis: 'derived',
        message: `List "${list.name}" has ${list.items.length} items. Each one is a swipe away; ${CHOICE_LIMIT} or fewer is easier to move through.`,
        source: SNAP_DESIGN,
        grade: 'docs',
      }));
  },
};

// Taps were sent to the app in more than one form (see capture-even.js). An app that answers
// a form the host does not send, and not the form it does send, ignores taps on the glasses.
// An app that answers no form is not reported: it may have nothing to do on a tap.
export const tapForm = {
  id: 'input/tap-form',
  run({ page }) {
    const taps = page.taps;
    if (!taps || taps.answers.device) return [];
    const findings = [];
    if (taps.answers.typed) {
      findings.push(
        fromRecord(
          'tap-has-no-event-type',
          taps.container === 'list'
            ? 'The app called the host after a list tap that carried eventType 0 and the item index, and not after the tap the glasses send on the first item, which leaves both out. Read eventType ?? 0 and currentSelectItemIndex ?? 0.'
            : 'The app called the host after a tap that carried eventType 0, and not after the tap the glasses send, which leaves eventType out. Read event.sysEvent ? (event.sysEvent.eventType ?? 0) : null.',
        ),
      );
    }
    if (taps.answers.text) {
      findings.push(
        fromRecord(
          'quickstart-reads-taps-from-text-event',
          'The app called the host after a tap sent as a textEvent, and not after the same tap sent as a sysEvent, which is how the simulator and one hardware report deliver it. Read taps from sysEvent too.',
        ),
      );
    }
    return findings;
  },
};

// Codes the menu and brightness rules report. Any other code the SDK logged, such as a
// z-order violation, is reported here: a refused rebuild or update leaves the last page in
// place, so the page rules alone would pass.
const HANDLED = ['TOO_MANY_MENU_ITEMS', 'INVALID_MENU_ITEM_NAME', 'INVALID_MENU_ITEM_ID', 'DUPLICATE_MENU_ITEM_ID', 'INVALID_TEXT_BRIGHTNESS'];
const SDK_CHECKS = 'https://hub.evenrealities.com/docs/build/display';

export const sdkRefused = {
  id: 'sdk/refused',
  run({ page }) {
    return (page.sdkErrors ?? [])
      .filter(e => !HANDLED.includes(e.code))
      .map(e => ({
        severity: 'error',
        basis: 'vendor',
        message: `The SDK refused a call before it reached the host: ${e.message} (${e.code})`,
        source: SDK_CHECKS,
        grade: 'docs',
      }));
  },
};

// Most rules need a page. The menu and brightness rules also report what the SDK refused, which
// leaves no page when the first one is refused.
const needsPage = rule => ({ id: rule.id, run: ctx => (ctx.page.containers ? rule.run(ctx) : []) });

export default [
  noPage,
  ...[containerCount, containerBounds, imageSize, containerName, eventCapture, tapForm, listLength, textLength, manyChoices].map(needsPage),
  menuLength,
  menuItemId,
  textBrightness,
  sdkRefused,
];
