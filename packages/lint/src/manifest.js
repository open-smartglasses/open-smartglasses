// Checks an Even Hub app.json against the store rules in the device profile: the required
// min_sdk_version, which evenhub pack also checks, and submission rules pack lets through.
// The CLI already rejects a bad package_id, edition, version, name length, permission shape
// and a missing entrypoint.

// x.y.z with an optional -prerelease and +build, as semver.org defines them: no leading zeros
// in numbers or in numeric prerelease identifiers, and no empty identifiers.
const NUM = '(0|[1-9]\\d*)';
const PRE = '(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)';
const SEMVER = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}(?:-(${PRE}(?:\\.${PRE})*))?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$`);

// Semver precedence of two prerelease tags such as "rc.1"; undefined is a release.
function comparePrerelease(a, b) {
  if (a === b) return 0;
  if (a === undefined) return 1; // 0.0.14 comes after 0.0.14-rc.1
  if (b === undefined) return -1;
  const x = a.split('.');
  const y = b.split('.');
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const xn = /^\d+$/.test(x[i]);
    const yn = /^\d+$/.test(y[i]);
    if (xn && yn) return BigInt(x[i]) < BigInt(y[i]) ? -1 : 1;
    if (xn !== yn) return xn ? -1 : 1; // numeric identifiers come first
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

// True when version is semver and sorts before the floor, build metadata ignored.
function belowFloor(version, floor) {
  const v = typeof version === 'string' && SEMVER.exec(version);
  const f = SEMVER.exec(floor);
  if (!v || !f) return false;
  for (let i = 1; i <= 3; i++) {
    if (BigInt(v[i]) !== BigInt(f[i])) return BigInt(v[i]) < BigInt(f[i]);
  }
  return comparePrerelease(v[4], f[4]) < 0;
}

const finding = (rule, severity, fact, message) => ({ rule, severity, basis: 'vendor', message, source: fact.source, grade: fact.grade });

export function checkManifest(manifest, device) {
  const store = device.store;
  if (!store) throw new Error(`No store rules for ${device.name}; --manifest applies to Even Hub apps.`);
  const findings = [];

  // A rule runs only on a fact with a source. A stated floor implies the field is required,
  // as in profiles written before minSdkVersionRequired, unless that fact says it is not.
  const known = fact => (fact && fact.grade !== 'unknown' && fact.value != null ? fact : null);
  const floor = known(store.minSdkVersion);
  const requiredFact = known(store.minSdkVersionRequired);
  const required = requiredFact ? (requiredFact.value ? requiredFact : null) : floor;
  const basis = requiredFact ?? floor;
  const declared = manifest.min_sdk_version;
  if (!basis) {
    // Nothing known about the field.
  } else if (declared == null) {
    if (required) {
      findings.push(
        finding('manifest/min-sdk', 'error', required, 'app.json has no min_sdk_version. The store requires it: set it to the SDK version the app is built with.'),
      );
    }
  } else if (typeof declared !== 'string') {
    findings.push(
      finding('manifest/min-sdk', 'error', basis, `min_sdk_version is ${JSON.stringify(declared)}, not a string. Write the SDK version as text, such as "0.0.16".`),
    );
  } else if (!SEMVER.test(declared)) {
    findings.push(
      finding('manifest/min-sdk', 'warn', basis, `min_sdk_version ${JSON.stringify(declared)} is not an x.y.z version. Set it to the SDK version the app is built with.`),
    );
  } else if (floor && belowFloor(declared, floor.value)) {
    findings.push(
      finding('manifest/min-sdk', 'error', floor, `min_sdk_version is ${declared}. The store requires ${floor.value} or later.`),
    );
  }

  const reserved = store.reservedName;
  const name = String(manifest.name ?? '');
  const hit = name.toLowerCase().indexOf(reserved.value.toLowerCase());
  if (hit >= 0) {
    findings.push(
      finding(
        'manifest/name',
        'warn',
        reserved,
        `The name "${name}" contains "${name.slice(hit, hit + reserved.value.length)}". The store rejects names that contain "${reserved.value}" in any case, unless the app is officially affiliated.`,
      ),
    );
  }

  const whitelist = store.networkWhitelist;
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  permissions.forEach((p, i) => {
    if (!whitelist.value || p?.name !== 'network' || (Array.isArray(p.whitelist) && p.whitelist.length)) return;
    findings.push(
      finding(
        'manifest/network-whitelist',
        'warn',
        whitelist,
        `permissions[${i}], network, has no whitelist. The submission guidelines require one; the packaging page calls it optional.`,
      ),
    );
  });
  return findings;
}
