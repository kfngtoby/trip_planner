#!/usr/bin/env node
/**
 * 10x Zero-Back-and-Forth Verification & CI Regression Gate
 *
 * Stages:
 *   1. Zero Legacy Personal PII Audit (source + dist/)
 *   2. Core Unit Tests (pin-sync, geo-engine, entitlements, worker, store.js localStorage migration)
 *   3. Dist & Security Header / Workbox SW Integrity Checks
 *   4. Real Headless Browser E2E (Playwright against `vite preview`):
 *      - Legacy localStorage['trip-companion-v3'] migration preserving user trips
 *      - MapLibre GL canvas & tiles render with zero CSP/page/console errors
 *      - Left-clicking itinerary stops, place rows, day filters, tabs & style toggle keeps all pins rendered
 *      - Automatic OpenFreeMap -> OSM raster tile fallback preserves all pins
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function step(title) {
  console.log(`\n=== ${title} ===`);
}

function walkFiles(dir, skipDirs = new Set(['node_modules', '.git', 'ios-native', '.agents'])) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!skipDirs.has(ent.name)) out.push(...walkFiles(full, skipDirs));
    } else {
      out.push(full);
    }
  }
  return out;
}

/* ==========================================================================
   STAGE 1: Zero Legacy Personal PII Audit (source + dist/)
   ========================================================================== */
function runPiiAudit() {
  step('1. Zero Legacy Personal PII Audit (source + dist/)');

  // Encoded markers so no literal personal strings appear anywhere in the repository.
  const FORBIDDEN_B64 = [
    'TU0wNjQ=',                 // old flight code 1
    'TU0wNjc=',                 // old flight code 2
    'Skw0ODQ=',                 // old flight code 3
    'U2VhdHMgNEU=',             // old seat assignment
    'c2VhZm9vZCBhbGxlcmd5',     // old personal dietary note
    'MzUuNzMyNjg2NA==',         // old private lodging latitude
    'dG9reW9fYWlyYm5i',         // old private lodging spot id
    'c3VtaWRhX2FpcmJuYg=='      // old private lodging spot id 2
  ];
  const forbidden = FORBIDDEN_B64.map((b) => Buffer.from(b, 'base64').toString('utf8'));
  const textExts = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.webmanifest', '.toml', '.yml', '.yaml', '.md']);
  const skipFiles = new Set(['SECURITY_AUDIT.md', 'package-lock.json']);

  const files = walkFiles(ROOT);
  const violations = [];
  for (const full of files) {
    const rel = path.relative(ROOT, full);
    const base = path.basename(full);
    if (skipFiles.has(base)) continue;
    if (!textExts.has(path.extname(full))) continue;
    const content = fs.readFileSync(full, 'utf8');
    const lower = content.toLowerCase();
    for (const token of forbidden) {
      if (lower.includes(token.toLowerCase())) {
        violations.push(`${rel} matched forbidden token hash(${Buffer.from(token).toString('base64').slice(0, 6)})`);
      }
    }
  }

  // Also ensure seed.js and dist/ never bundle the retired seed ID 'trip-setouchi' (store.js migration ID check is expected).
  const seedText = fs.readFileSync(path.join(ROOT, 'seed.js'), 'utf8');
  assert.ok(!seedText.includes('trip-setouchi'), 'seed.js must not contain retired trip-setouchi ID');
  assert.equal(violations.length, 0, `Legacy personal PII found:\n${violations.join('\n')}`);
  console.log(`PASS: Scanned ${files.length} files (source + dist/) — 0 personal PII violations.`);
}

/* ==========================================================================
   STAGE 2: Core Module Unit Tests + store.js Legacy Migration Test
   ========================================================================== */
async function runUnitTests() {
  step('2. Core Unit Tests (pin-sync, geo-engine, entitlements, worker, store.js migration)');

  // 2a. pin-sync.js
  const pinSync = await import(path.join(ROOT, 'src/location/pin-sync.js'));
  const sampleTrip = {
    id: 'tr-1',
    days: [
      { id: 'd1', date: '2026-10-16', items: [{ id: 'i1', title: 'Stop A', spotId: 's1' }] },
      { id: 'd2', date: '2026-10-17', items: [{ id: 'i2', title: 'Ghost', spotId: 'missing' }] }
    ],
    spots: [
      { id: 's1', name: 'Place A', lat: 35.67, lon: 139.70, days: ['d2'], backup: true },
      { id: 's2', name: 'Place B', lat: 35.68, lon: 139.71, days: ['d1'], backup: false }
    ]
  };
  const rec = pinSync.reconcileTripPins(sampleTrip);
  assert.equal(rec.changed, true);
  assert.deepEqual(sampleTrip.spots[0].days, ['d1']);
  assert.equal(sampleTrip.spots[0].backup, false);
  assert.deepEqual(sampleTrip.spots[1].days, []);
  assert.equal(sampleTrip.days[1].items[0].spotId, '');

  pinSync.moveStopToDay(sampleTrip, 'd1', 'i1', 'd2');
  assert.deepEqual(sampleTrip.spots[0].days, ['d2']);

  pinSync.syncOverviewSpotDaysEdit(sampleTrip, 's2', ['d1', 'd2']);
  assert.deepEqual(sampleTrip.spots[1].days, ['d1', 'd2']);
  assert.equal(sampleTrip.days[0].items.some((x) => x.spotId === 's2'), true);

  pinSync.deleteStopAndSync(sampleTrip, 'd2', 'i1');
  assert.deepEqual(sampleTrip.spots[0].days, []);
  console.log('PASS: pin-sync.js (reconcile, move, syncOverviewSpotDaysEdit, deleteStopAndSync)');

  // 2b. geo-engine.js
  const geo = await import(path.join(ROOT, 'src/location/geo-engine.js'));
  assert.equal(geo.isValidCoord(35.6764, 139.6993), true);
  assert.equal(geo.isValidCoord(95, 139.6993), false);
  assert.equal(geo.isValidCoord(NaN, 139.6993), false);
  assert.equal(geo.safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(geo.safeHttpUrl('https://example.com/ok'), 'https://example.com/ok');
  const distKm = geo.haversineKm({ lat: 35.6584, lon: 139.7022 }, { lat: 35.6764, lon: 139.6993 });
  assert.ok(distKm > 1.5 && distKm < 2.5, `Expected ~2km between Shibuya Sky and Meiji Jingu, got ${distKm}`);
  const ranked = geo.rankCandidates(
    [
      { name: 'Shibuya Sky', lat: 35.6584, lon: 139.7022, city: 'Tokyo' },
      { name: 'Shibuya Sky Far', lat: 34.9858, lon: 135.7588, city: 'Kyoto' }
    ],
    { query: 'Shibuya Sky', anchor: { lat: 35.66, lon: 139.70, source: 'day' } }
  );
  assert.equal(ranked[0].name, 'Shibuya Sky');
  const rankedZh = geo.rankCandidates(
    [
      { name: '渋谷カフェ', lat: 35.6595, lon: 139.7004, city: 'Tokyo', cat: 'food' }
    ],
    { query: '渋谷', anchor: { lat: 35.66, lon: 139.70, source: 'day', cat: 'food' }, lang: 'zh' }
  );
  assert.ok(/完全相符|步行|公里|同區|類別|相符/.test(rankedZh[0]?.reason || ''), `Expected localized ZH reason, got ${rankedZh[0]?.reason}`);
  console.log('PASS: geo-engine.js (coord validation, safeHttpUrl, haversineKm, rankCandidates EN/ZH)');

  // 2c. entitlements.js
  const ent = await import(path.join(ROOT, 'src/monetization/entitlements.js'));
  assert.equal(ent.PRICING.monthly.raw, 4.99);
  assert.equal(ent.PRICING.annual.raw, 39);
  assert.equal(ent.FEATURES.local_trips.proOnly, false);
  assert.equal(ent.FEATURES.group_sync.proOnly, true);
  assert.equal(ent.canUseFeature('local_trips').allowed, true);
  assert.equal(ent.canUseFeature('group_sync').allowed, false);
  const unpaidRes = await ent.purchasePro('annual');
  assert.equal(unpaidRes.ok, false);
  assert.equal(ent.isPro(), false);
  console.log('PASS: entitlements.js (pricing, gates & zero unpaid Pro bypass)');

  // 2d. worker/src/index.js
  const workerMod = await import(path.join(ROOT, 'worker/src/index.js'));
  const secret = 'test-entitlement-secret-key-at-least-32-chars';
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const tok = await workerMod.signEntitlementToken({ sub: 'dev-1', tier: 'pro', plan: 'annual', exp }, secret);
  const verified = await workerMod.verifyEntitlementToken(tok, secret);
  assert.equal(verified?.sub, 'dev-1');
  assert.equal(verified?.tier, 'pro');
  assert.equal(verified?.plan, 'annual');
  const badVerified = await workerMod.verifyEntitlementToken(tok + 'tampered', secret);
  assert.equal(badVerified, null);
  const nonProTok = await workerMod.signEntitlementToken({ sub: 'dev-1', tier: 'free', exp }, secret);
  assert.equal(await workerMod.verifyEntitlementToken(nonProTok, secret), null);

  const corsRes = await workerMod.default.fetch(
    new Request('https://worker.example/api/geo/search?q=tokyo', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' }
    }),
    { ALLOWED_ORIGINS: 'https://kfngtoby.github.io' }
  );
  assert.equal(corsRes.headers.get('Access-Control-Allow-Origin'), null, 'Disallowed origin must not receive ACAO');

  for (const goodUrl of [
    'https://maps.app.goo.gl/abc123',
    'https://maps.apple.com/?ll=35.6595,139.7004&q=Shibuya',
    'https://g.co/kgs/xyz789',
    'https://www.google.com/maps/place/Tokyo/@35.6812,139.7671,15z',
    'https://www.google.co.jp/maps/place/Tokyo/@35.6812,139.7671,15z'
  ]) {
    assert.equal(workerMod.validateMapLinkUrl(goodUrl).ok, true, `Expected allowlisted URL to pass: ${goodUrl}`);
  }
  for (const badUrl of [
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'https://evil.example.com/maps',
    'https://google.top/maps/place/Test',
    'javascript:alert(1)',
    'https://user:pass@maps.google.com/'
  ]) {
    assert.equal(workerMod.validateMapLinkUrl(badUrl).ok, false, `Expected SSRF/evil URL to reject: ${badUrl}`);
  }
  const appleExtracted = workerMod.extractMapInfoFromUrl('https://maps.apple.com/?ll=35.6595,139.7004&q=Shibuya%20Sky');
  assert.ok(Math.abs(appleExtracted.lat - 35.6595) < 0.001 && Math.abs(appleExtracted.lon - 139.7004) < 0.001);
  assert.equal(appleExtracted.name, 'Shibuya Sky');
  const gmapsExtracted = workerMod.extractMapInfoFromUrl('https://www.google.com/maps/place/Tokyo+Tower/@35.6586,139.7454,17z');
  assert.ok(Math.abs(gmapsExtracted.lat - 35.6586) < 0.001 && Math.abs(gmapsExtracted.lon - 139.7454) < 0.001);
  console.log('PASS: worker/src/index.js (JWT sign/verify, tamper reject, strict CORS, SSRF map-link allowlist & coord extraction)');

  // 2e. store.js legacy localStorage migration in sandboxed VM
  const storageMap = new Map();
  const mockLegacyDb = {
    version: 3,
    trips: [
      {
        id: 'trip-setouchi',
        name: 'Legacy Seed Snapshot',
        currency: 'JPY',
        members: [{ id: 'm1', name: 'You' }],
        days: [{ id: 'd1', date: '2026-01-01', title: 'Old Day', place: 'Old', items: [] }],
        spots: [],
        expenses: [],
        settlements: []
      },
      {
        id: 'trip-user-preserved',
        name: 'Custom User Trip',
        currency: 'USD',
        members: [{ id: 'm1', name: 'You' }],
        days: [{ id: 'ud1', date: '2026-11-01', title: 'User Day', place: 'Sapporo', items: [] }],
        spots: [],
        expenses: [],
        settlements: []
      }
    ]
  };
  storageMap.set('trip-companion-v3', JSON.stringify(mockLegacyDb));

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    URL,
    structuredClone,
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => { storageMap.set(k, String(v)); },
      removeItem: (k) => { storageMap.delete(k); }
    },
    window: {
      addEventListener: () => {},
      dispatchEvent: () => {},
      __tpPinSync: pinSync
    },
    document: {
      addEventListener: () => {},
      visibilityState: 'visible',
      querySelector: () => null,
      querySelectorAll: () => []
    },
    navigator: { platform: 'Linux', maxTouchPoints: 0, userAgent: 'Node' }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'seed.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'store.js'), 'utf8'), sandbox);
  vm.runInContext('loadDb();', sandbox);

  const migratedRaw = storageMap.get('trip-companion-v3');
  assert.ok(migratedRaw, 'Migrated DB must be flushed to localStorage immediately');
  assert.equal(migratedRaw.includes('trip-setouchi'), false, 'Retired legacy seed ID must be purged from localStorage');
  const migratedParsed = JSON.parse(migratedRaw);
  const ids = migratedParsed.trips.map((t) => t.id);
  assert.deepEqual(ids, ['trip-tokyo-kyoto-demo', 'trip-user-preserved']);
  const parsedApple = vm.runInContext("parseGmapsLink('https://maps.apple.com/?ll=35.6595,139.7004&q=Shibuya+Sky')", sandbox);
  assert.ok(parsedApple && Math.abs(parsedApple.lat - 35.6595) < 0.001 && Math.abs(parsedApple.lon - 139.7004) < 0.001, 'Apple Maps link must parse in store.js');
  const parsedRawCoord = vm.runInContext("parseGmapsLink('35.6595, 139.7004')", sandbox);
  assert.ok(parsedRawCoord && Math.abs(parsedRawCoord.lat - 35.6595) < 0.001 && Math.abs(parsedRawCoord.lon - 139.7004) < 0.001, 'Raw coords must parse in store.js');
  console.log('PASS: store.js legacy localStorage migration & Apple Maps / raw coord parsing');

  // 2f. store.js flushDb() excludes _vaultId trips from plaintext localStorage
  let persistedCipherCalls = 0;
  sandbox.window.__tpVault = { persist: () => { persistedCipherCalls++; } };
  vm.runInContext(
    `db.trips.push({ id: 'priv-v1', _vaultId: 'christmas-13d', name: 'Hidden', currency: 'JPY', members: [{id:'m1',name:'You'}], days: [], spots: [], expenses: [], settlements: [] }); flushDb();`,
    sandbox
  );
  const afterVaultFlushRaw = storageMap.get('trip-companion-v3') || '';
  assert.equal(afterVaultFlushRaw.includes('priv-v1'), false, 'Unlocked _vaultId trip must NEVER be written in plaintext to localStorage');
  assert.equal(persistedCipherCalls, 1, 'flushDb must route _vaultId trips through encrypted persist()');
  console.log('PASS: store.js flushDb() keeps _vaultId trips out of plaintext localStorage');

  // 2g. trip-vault.js Web Crypto round-trip & christmas-vault.json integrity
  const vaultMod = await import(path.join(ROOT, 'src/vault/trip-vault.js'));
  const syntheticTrip = {
    id: 'synthetic-vault-trip',
    name: 'Synthetic Test Trip',
    currency: 'JPY',
    days: [{ id: 'd1', date: '2026-12-25', items: [] }],
    spots: []
  };
  const synthEnv = await vaultMod.encryptTripPayload(syntheticTrip, 'synthetic-test-passphrase-99', {
    id: 'synth',
    iterations: 100000
  });
  assert.equal(synthEnv.cipher, 'AES-256-GCM');
  assert.equal(synthEnv.kdf, 'PBKDF2-SHA256');
  const dec = await vaultMod.decryptTripPayload(synthEnv, 'synthetic-test-passphrase-99');
  assert.equal(dec.trip.id, 'synthetic-vault-trip');
  const reEnv = await vaultMod.reencryptWithKey(
    { ...dec.trip, name: 'Edited Synthetic' },
    dec.key,
    dec.saltB64,
    dec.iterations,
    'synth'
  );
  assert.notEqual(reEnv.iv, synthEnv.iv, 'Re-encryption must generate a fresh random IV');
  const dec2 = await vaultMod.decryptTripPayload(reEnv, 'synthetic-test-passphrase-99');
  assert.equal(dec2.trip.name, 'Edited Synthetic');
  await assert.rejects(() => vaultMod.decryptTripPayload(synthEnv, 'wrong-passphrase'), 'Wrong passphrase must reject');

  const bundledVaultJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/vault/christmas-vault.json'), 'utf8'));
  assert.equal(bundledVaultJson.v, 1);
  assert.equal(bundledVaultJson.cipher, 'AES-256-GCM');
  assert.equal(bundledVaultJson.kdf, 'PBKDF2-SHA256');
  assert.ok(bundledVaultJson.iterations >= 600000, 'Bundled vault must use >= 600,000 PBKDF2 iterations');
  assert.ok(bundledVaultJson.ct && bundledVaultJson.ct.length > 500, 'Bundled vault must contain full encrypted payload');
  await assert.rejects(() => vaultMod.decryptTripPayload(bundledVaultJson, 'wrong-passphrase-test'));
  console.log('PASS: trip-vault.js (AES-256-GCM round-trip, fresh IV, wrong-passphrase reject, bundled vault >= 600k PBKDF2)');

  // 2g. Expense Import & 3-Tier Diff Reconciliation Engine unit tests
  const impMod = await import(new URL('../src/expenses/import-engine.js', import.meta.url).href);
  const impTrip = {
    currency: 'HKD',
    maxMembers: 6,
    days: [{ id: 'd1', date: '2026-12-15' }, { id: 'd2', date: '2026-12-16' }],
    members: [
      { id: 'm1', name: 'Toby' },
      { id: 'm2', name: 'Kiko' },
      { id: 'm3', name: 'Yume' }
    ],
    expenses: [
      { id: 'e_ramen', name: '一蘭拉麵', amount: 12000, category: 'Food', dayId: 'd1', paid: { m2: 12000 }, owed: { m1: 4000, m2: 4000, m3: 4000 }, mode: 'equal', updatedAt: 1000 },
      { id: 'e_hotel', name: 'Hotel', amount: 180000, category: 'Accommodation', dayId: 'd1', paid: { m1: 180000 }, owed: { m1: 60000, m2: 60000, m3: 60000 }, mode: 'equal', updatedAt: 9000 },
      { id: 'e_711', name: '7-Eleven', amount: 2600, category: 'Food', dayId: 'd2', paid: { m1: 2600 }, owed: { m1: 1300, m2: 1300 }, mode: 'equal', updatedAt: 1000 }
    ]
  };

  // Chinese bilingual headers + Row 2 frozen totals + per-person columns + _id diff + duplicate-ID guard + conflict guard + fuzzy safe default + auto-FX
  const zhGrid = [
    ['日期', '項目', '金額', '幣別', '付款人', '類別', '換算 (HKD)', 'Toby', 'Kiko', 'Yume', '核對', '_id'],
    ['合計', '5 筆開支', '', '', '', '', '2500', '', '', '', '✓ 全部正常', ''],
    // 1. Tier-1 ID update: edited amount (120 -> 150) & payer (Kiko -> Toby)
    ['2026-12-15', '一蘭拉麵', 'HK$150', 'HKD', 'Toby', '餐飲', '150', '', '', '', '✓ 平均', 'e_ramen'],
    // 2. Duplicate-ID guard: user copy-pasted e_ramen row in Sheets -> MUST be treated as NEW, never overwrite!
    ['12月15日', '一蘭拉麵 (宵夜)', '¥2,000', 'JPY', 'Toby', '餐飲', '', '✓', '✓', '', '✓ 2人平分', 'e_ramen'],
    // 3. Conflict guard: e_hotel has updatedAt=9000 > exportedAt=5000 -> flagged appNewer & skipped by default
    ['2026-12-15', 'Hotel', '1900', 'HKD', 'Toby', '住宿', '1900', '', '', '', '✓ 平均', 'e_hotel'],
    // 4. Safe fuzzy match: second 7-Eleven on same day without _id -> MUST default action to 'add', NEVER auto-overwrite!
    ['Dec 16', '7-Eleven', '¥600', 'JPY', 'Kiko', '餐飲', '', '300', '300', '', '✓ 吻合', ''],
    // 5. Exact per-person percent split
    ['Day 2', '門票', '1000', 'HKD', 'Yume', '景點活動', '1000', '50%', '30%', '20%', '✓ 百分比', '']
  ];
  const plan = await impMod.planExpenseImport(impTrip, zhGrid, {
    exportedAt: 5000,
    fxRates: { JPY: 0.052 },
    zh: true
  });
  assert.equal(plan.summary.errorCount, 0, `Expected 0 errors, got ${JSON.stringify(plan.rows.filter(r => r.status === 'error'))}`);
  assert.equal(plan.rows[0].status, 'update', 'Row 1 with _id e_ramen must be update');
  assert.equal(plan.rows[0].action, 'update', 'Non-conflicting _id update must default to update');
  assert.ok(plan.rows[0].changes.some(c => c.field === 'amount') && plan.rows[0].changes.some(c => c.field === 'paid'), 'Diff must report amount & paid changes');
  assert.equal(plan.rows[1].status, 'new', 'Copy-pasted duplicate _id row must be treated as NEW');
  assert.equal(plan.rows[1].record.amount, 10400, '¥2,000 * 0.052 must convert to 10400 cents (HK$104.00)');
  assert.deepEqual(plan.rows[1].record.owed, { m1: 5200, m2: 5200 }, '✓ subset columns must split equally among checked members');
  assert.equal(plan.rows[2].status, 'update', 'Edited e_hotel must be update');
  assert.equal(plan.rows[2].appNewer, true, 'e_hotel with updatedAt > exportedAt must flag appNewer');
  assert.equal(plan.rows[2].action, 'skip', 'appNewer conflict must default safely to skip');
  assert.equal(plan.rows[3].status, 'fuzzy', 'Second 7-Eleven on same day must be fuzzy');
  assert.equal(plan.rows[3].action, 'add', 'Fuzzy match MUST default safely to add (never auto-overwrite)');
  assert.deepEqual(plan.rows[4].record.owed, { m1: 50000, m2: 30000, m3: 20000 }, 'Per-person percent columns must allocate cleanly');
  assert.equal(plan.rows[4].record.category, 'Attractions', '景點活動 must map to canonical Attractions');

  const applied = impMod.applyExpenseImportPlan(impTrip, plan);
  assert.equal(applied.updated, 1, 'Should apply 1 update (e_ramen)');
  assert.equal(applied.added, 3, 'Should add 3 new rows (dup-id, fuzzy 7-Eleven, tickets)');
  assert.equal(impTrip.expenses.find(e => e.id === 'e_ramen').amount, 15000, 'e_ramen amount must update to 15000');
  assert.equal(impTrip.expenses.find(e => e.id === 'e_hotel').amount, 180000, 'Conflicting e_hotel must stay untouched');

  // Pasted Notes / WhatsApp lines parser
  const pasted = impMod.parsePastedExpenseText('12/15 一蘭拉麵 ¥1,500 Toby\n12/16 機場快線 HK$200 Kiko', 'HKD');
  assert.equal(pasted.length, 3, 'Pasted notes must parse header + 2 rows');
  assert.equal(pasted[1][2], '1500');
  assert.equal(pasted[1][3], 'JPY');
  console.log('PASS: import-engine.js (bilingual EN/ZH, per-person columns, auto-FX, _id diff, dup-ID guard, safe fuzzy, appNewer conflict, paste parser)');

  // 2h. Itinerary Import, Smart Pin Extractor & 3-Tier Diff Engine unit tests
  const itinMod = await import(new URL('../src/itinerary/import-engine.js', import.meta.url).href);
  // Exact !3d!4d pin MUST win over @camera center!
  const gPin = itinMod.extractPinCoords('https://www.google.com/maps/place/Senso-ji/@35.710000,139.790000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d35.714765!4d139.796655');
  assert.equal(gPin.lat, 35.714765);
  assert.equal(gPin.lon, 139.796655);
  assert.equal(gPin.approx, false);
  const aPin = itinMod.extractPinCoords('https://maps.apple.com/?ll=35.658462,139.702247&q=Shibuya+Sky');
  assert.equal(aPin.lat, 35.658462);
  assert.equal(aPin.approx, false);
  const vpPin = itinMod.extractPinCoords('https://www.google.com/maps/@35.68,139.76,15z');
  assert.equal(vpPin.approx, true);

  const itinTrip = {
    days: [{ id: 'd1', date: '2026-12-15', items: [{ id: 'i_senso', time: '09:30', title: '淺草寺', note: '', spotId: 'p1', cat: 'sights', updatedAt: 1000 }] }],
    spots: [{ id: 'p1', name: '淺草寺', lat: 35.714765, lon: 139.796655, cat: 'sights', days: ['d1'] }]
  };
  const itinGrid = [
    ['日數', '日期', '時間', '行程', '地點', '地圖連結 (選填)', '座標 (選填)', '類別', '備註', '地圖預覽', '_id'],
    ['合計', '2 天', '', '3 個景點', '', '2 個連結', '1 個座標', '', '', '', ''],
    // 1. Tier-1 _id update: time changed 09:30 -> 10:00
    ['1', '2026-12-15', '10:00', '淺草寺', '淺草寺', '', '35.714765, 139.796655', '景點', '早點去', '', 'i_senso'],
    // 2. Duplicate-ID guard -> treated as NEW, plus short link resolved via async callback!
    ['1', '2026-12-15', '17:00', 'Shibuya Sky', 'Shibuya Sky', 'https://maps.app.goo.gl/fake123', '', 'Flight', '', '', 'i_senso'],
    // 3. Unpinned place name only (offline-safe, still importable!)
    ['2', '', '12:00', '一蘭拉麵', '一蘭拉麵 澀谷', '', '', '餐飲', '', '', '']
  ];
  const iPlan = await itinMod.planItineraryImport(itinTrip, itinGrid, {
    zh: true,
    startDate: '2026-12-15',
    resolveShortLink: async () => ({ lat: 35.658462, lon: 139.702247 })
  });
  assert.equal(iPlan.rows.length, 3, 'Summary row must be skipped leaving 3 itinerary rows');
  assert.equal(iPlan.rows[0].status, 'update');
  assert.ok(iPlan.rows[0].changes.some(c => c.field === 'time'), 'Time edit must appear in diff');
  assert.equal(iPlan.rows[1].status, 'new', 'Duplicate _id row must be treated as NEW');
  assert.equal(iPlan.rows[1].record.cat, 'flight', 'Legacy English Flight category must map to canonical flight');
  assert.equal(iPlan.rows[1].pinStatus, 'resolved', 'Short link must resolve to coordinates');
  assert.equal(iPlan.rows[1].record.coords.lat, 35.658462);
  assert.equal(iPlan.rows[2].pinStatus, 'unpinned', 'Place without link must be marked unpinned without error');
  assert.equal(iPlan.rows[2].record.cat, 'food', 'Chinese category 餐飲 must map to canonical food');
  assert.equal(iPlan.rows[2].record.isoDate, '2026-12-16', 'Uncached blank Date must resolve from Day + startDate');

  const iApplied = itinMod.applyItineraryImportPlan(itinTrip, iPlan);
  assert.equal(iApplied.updated, 1);
  assert.equal(iApplied.added, 2);
  assert.equal(iApplied.newDays, 1);
  assert.equal(itinTrip.days[0].items.find(x => x.id === 'i_senso').time, '10:00');
  assert.ok(itinTrip.spots.some(s => s.name === 'Shibuya Sky' && s.lat === 35.658462), 'Resolved spot must get real map pin');
  console.log('PASS: itinerary/import-engine.js (!3d!4d pin priority, Apple ?ll=, short-link resolve, ZH/EN, canonical CATS, uncached Date fallback, _id diff, dup-ID guard)');

  // 2i. Shopping List Diff & Reconciliation Engine unit tests
  const shopImp = await import(new URL('../src/shopping/import-engine.js', import.meta.url).href);
  const shopTrip = {
    members: [{ id: 'm1', name: 'Toby' }],
    shopping: [{ id: 'sh1', name: 'Loxonin S', jpName: 'ロキソニンS', store: '松本清', qty: 1, estPrice: 1200, estCur: 'JPY', bought: false, note: '' }]
  };
  const shopGrid = [
    ['狀態', '店舖 / 地點', '商品名稱', '日文原名 (問店員用)', '數量', '預估單價', '幣別', '原幣小計', '換算 (HKD)', '幫邊個買', '備註 / 規格', '圖片連結', '_id'],
    ['1/2', '', '2 件商品', '', '3', '', '', '—', '176.40', '', '', '', ''],
    ['✅ 已買', '松本清', 'Loxonin S', 'ロキソニンS', '2', '1200', 'JPY', '2400', '117.60', 'Toby', '24錠', '', 'sh1'],
    ['⬜ 待買', 'Donki', '蒸氣眼罩', 'めぐりズム', '1', '1080', 'JPY', '1080', '52.92', 'Toby', '', '', 'sh1']
  ];
  const sPlan = shopImp.planShoppingImport(shopTrip, shopGrid, { zh: true });
  assert.equal(sPlan.rows.length, 2, 'Totals row must be skipped leaving 2 shopping items');
  assert.equal(sPlan.rows[0].status, 'update');
  assert.ok(sPlan.rows[0].changes.some(c => c.field === 'bought') && sPlan.rows[0].changes.some(c => c.field === 'qty'));
  assert.equal(sPlan.rows[1].status, 'new', 'Duplicate _id shopping row must be treated as NEW');
  const sApp = shopImp.applyShoppingImportPlan(shopTrip, sPlan);
  assert.equal(sApp.updated, 1);
  assert.equal(sApp.added, 1);
  assert.equal(shopTrip.shopping.find(x => x.id === 'sh1').bought, true);
  assert.equal(shopTrip.shopping.find(x => x.id === 'sh1').qty, 2);
  console.log('PASS: shopping/import-engine.js (bilingual ZH/EN, _id diff, dup-ID guard, bought/qty delta, totals row skip)');

  // 2j. Master 3-Tab Excel Workbook 21-Bug Regression Suite (using real ExcelJS)
  const vmMod = await import('node:vm');
  const xlCtx = {
    window: {},
    Buffer, Uint8Array, ArrayBuffer, DataView, setTimeout, clearTimeout, TextEncoder, TextDecoder, Promise, URL,
    language: 'zh',
    EXPENSE_CATS: ['Accommodation', 'Flights', 'Transport', 'Food', 'Shopping', 'Attractions', 'Other'],
    CSV_NOTE_TAGS: [],
    todayIso: () => '2026-12-15',
    addDays: (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); },
    memberName: (tr, id) => (tr.members || []).find(m => m.id === id)?.name || id,
    console
  };
  xlCtx.self = xlCtx.window;
  xlCtx.globalThis = xlCtx;
  vmMod.createContext(xlCtx);
  vmMod.runInContext(fs.readFileSync(path.join(ROOT, 'exceljs.min.js'), 'utf8'), xlCtx);
  vmMod.runInContext(fs.readFileSync(path.join(ROOT, 'xlsx.js'), 'utf8'), xlCtx);
  const ExcelJS = xlCtx.window.ExcelJS;
  assert.ok(ExcelJS?.Workbook, 'ExcelJS must load in test VM');

  // Test 1: Blank template with 13 days & 7 members
  const trip13 = {
    name: 'Japan 13D',
    currency: 'HKD',
    days: Array.from({ length: 13 }, (_, i) => ({ id: `d${i + 1}`, date: xlCtx.addDays('2026-12-15', i), items: [] })),
    spots: [],
    members: ['Toby', 'Kiko', 'Yume', 'M4', 'M5', 'M6', 'M7'].map((name, i) => ({ id: `m${i + 1}`, name })),
    expenses: [],
    shopping: []
  };
  const blankWb = xlCtx.xlsxBuild(ExcelJS, trip13, new Date('2026-12-15T00:00:00Z'), 'blank');
  const wsItin = blankWb.getWorksheet('行程');
  const wsExp = blankWb.getWorksheet('開支');
  const wsShop = blankWb.getWorksheet('購物清單');
  assert.ok(wsItin && wsExp && wsShop, 'Master workbook must contain all 3 ZH tabs');
  // #1: Blank template has NO pre-filled day in A3, Row 2 Days formula returns 0 天 when D is empty, By-Day uses COUNTIFS
  assert.equal(wsItin.getCell('A3').value, null, '#1 Blank template must NOT pre-fill Day numbers in A3');
  assert.ok(wsItin.getCell('B2').value.formula.includes('COUNTA(D3:D302)=0'), '#1 Row 2 days formula must check COUNTA(D)=0');
  assert.ok(wsItin.getCell('N8').value.formula.includes('COUNTIFS($A$3:$A$302,1,$D$3:$D$302,"<>")'), '#1 By-Day must use COUNTIFS non-empty Stop');
  // #2: By-Day covers Day 11-13 (not capped at 10)
  assert.equal(wsItin.getCell('M20').value, '第 13 天', '#2 By-Day must include Day 13');
  // #3: Capacity >= 300 rows (rows 3..302)
  assert.ok(wsItin.getCell('B302').value?.formula, '#3 Itinerary must have at least 300 formula rows');
  // #4: All 13 canonical CATS in Category list
  assert.equal(wsItin.getCell('M23').value, '航班', '#4 Category list must include Flight (航班)');
  assert.equal(wsItin.getCell('M24').value, '鐵路 / 新幹線', '#4 Category list must include Train (鐵路 / 新幹線)');
  // #5 & #6: Coordinates col G + Map Preview checks LEFT(F,4)="http"
  assert.equal(wsItin.getCell('G1').value, '座標 (選填)', '#6 Coordinates column must exist at G1');
  assert.ok(wsItin.getCell('J3').value.formula.includes('LEFT(F3,4)="http"'), '#5 Map preview must validate http URLs');
  // #8: Time validation warning on C3:C302
  assert.ok(wsItin.dataValidations.model['C3:C302']?.type === 'time', '#8 Time column must have time validation');

  // #9-#17: Expenses checks
  assert.ok(wsExp.getCell('G3').value.formula.includes('ISNA(MATCH(D3,'), '#13 Converted formula must reject unknown/blank currency');
  assert.ok(wsExp.getCell('O3').value.formula.includes('勿混用 ✓ 與數字'), '#12 Check formula must warn on mixed ✓ and numbers');
  assert.ok(wsExp.getCell('O3').value.formula.includes('百分比'), '#11 Check formula must accept 50%/50% percent splits');
  assert.ok(wsExp.getCell('O3').value.formula.includes('ABS(SUM(H3:N3)-G3)<=0.02'), '#10 Check formula must accept converted currency splits');
  assert.ok(wsExp.getCell('O3').value.formula.includes('未知幣別'), '#13 Check formula must warn on unknown currency');
  // Settlement share formula (#9 ✓ SUMIFS + #14 dynamic COUNTA)
  // M=7: C_P0=8..14, C_CHECK=15(O), C_ID=16(P), C_H_UNIT=17(Q), C_H_MULT=18(R), spacer=19(S), C_HELP=20(T); 11 curs -> fxLast=12, balRow0=15, balLast=21, catRow0=24
  const shareCell = wsExp.getCell(15, 22); // Col V (balCol0 + 2) for 7 members (balRow0 = 15)
  assert.ok(shareCell.value.formula.includes('SUMIFS(') && shareCell.value.formula.includes('COUNTA(') && shareCell.value.formula.includes('SUMPRODUCT('), '#9/#14 Settlement share must use SUMIFS (✓), dynamic COUNTA, and SUMPRODUCT');
  // #15: Canonical EXPENSE_CATS all localized to ZH (no EN/ZH mix)
  const catRow0 = 24;
  const zhCats = Array.from({ length: 7 }, (_, i) => wsExp.getCell(catRow0 + i, 20).value);
  assert.deepEqual(zhCats, ['住宿', '機票', '交通', '餐飲', '購物', '景點活動', '其他'], '#15 Category list must be 100% consistent ZH');
  // #16: Row 2 person totals reference Settlement Box Share
  assert.equal(wsExp.getCell('H2').value.formula, 'V15', '#16 Row 2 person total must link to Settlement Share');
  // #17: Capacity >= 200 rows & JPY default 0.049
  assert.ok(wsExp.getCell('G202').value?.formula, '#17 Expenses must have at least 200 formula rows');
  assert.equal(wsExp.getCell(3, 21).value, 0.049, '#17 Default JPY rate must be 0.049');

  // #18-#21: Shopping checks (+ Day link column K)
  assert.equal(wsShop.getCell('I1').value, '換算 (HKD)', '#18 Shopping must have Converted (HKD) column');
  assert.equal(wsShop.getCell('K1').value, '日數', 'Shopping must include optional Day column for Days↔Shopping link');
  assert.equal(wsShop.getCell('H2').value, '—', '#18 Mixed-currency Subtotal row 2 must not sum raw currencies');
  assert.ok(wsShop.getCell('I3').value.formula.includes("'開支'!"), '#18 Shopping Converted must reference Expenses FX table');
  assert.equal(wsShop.getCell('P10').value, '其他店舖', '#19 By-Store summary must include Other stores catch-all row');
  assert.ok(wsShop.dataValidations.model['G3:G202'] && wsShop.dataValidations.model['J3:J202'] && wsShop.dataValidations.model['K3:K202']?.type === 'whole', '#20 Currency, For-whom, and Day (1..N) validations must exist');
  assert.ok(wsShop.getCell('I202').value?.formula, '#21 Shopping must have at least 200 formula rows');

  // Round-trip sample workbook writeBuffer -> readGrid -> planShoppingImport dayId resolution
  const sampleWb = xlCtx.xlsxBuild(ExcelJS, trip13, new Date('2026-12-15T00:00:00Z'), 'sample');
  const buf = await sampleWb.xlsx.writeBuffer();
  const rItin = await xlCtx.xlsxReadGrid(ExcelJS, buf);
  const rExp = await xlCtx.expXlsxReadGrid(ExcelJS, buf);
  const rShop = await xlCtx.shopXlsxReadGrid(ExcelJS, buf);
  assert.equal(rItin.startDate, '2026-12-15', '#7 xlsxReadGrid must extract Start date from Trip Setup');
  assert.ok(!rExp.grid[0].some(h => /^_h_/.test(h)), 'expXlsxReadGrid must exclude hidden _h_* helper columns');
  assert.equal(rExp.fxRates.JPY, 0.049, 'expXlsxReadGrid must read JPY 0.049 from FX box');
  assert.ok(rShop.length >= 5, 'shopXlsxReadGrid must round-trip sample shopping rows');
  const shopDayPlan = shopImp.planShoppingImport(trip13, rShop, { zh: true });
  assert.equal(shopDayPlan.rows[0].record.dayId, 'd1', 'Shopping Day 1 must resolve to trip13.days[0].id (d1)');
  assert.equal(shopDayPlan.rows[2].record.dayId, 'd2', 'Shopping Day 2 must resolve to trip13.days[1].id (d2)');

  // Verify EN workbook stops before 'Status options' helper column and sorts export by Day 1 -> Day 2 -> unassigned
  xlCtx.language = 'en';
  const enTrip = {
    ...trip13,
    shopping: [
      { id: 's_none', name: 'AnyDay Item', store: 'Donki', qty: 1, estPrice: 500, estCur: 'JPY', dayId: '', bought: false },
      { id: 's_d3', name: 'Day3 Item', store: 'Loft', qty: 1, estPrice: 1200, estCur: 'JPY', dayId: 'd3', bought: false },
      { id: 's_d1', name: 'Day1 Item', store: 'Matsukiyo', qty: 1, estPrice: 900, estCur: 'JPY', dayId: 'd1', bought: false }
    ]
  };
  const enWb = xlCtx.xlsxBuild(ExcelJS, enTrip, new Date('2026-12-15T00:00:00Z'), 'export');
  const enBuf = await enWb.xlsx.writeBuffer();
  const enShopGrid = await xlCtx.shopXlsxReadGrid(ExcelJS, enBuf);
  assert.equal(enShopGrid[0].filter(h => h === 'Status').length, 1, 'EN shopXlsxReadGrid must stop before Status options helper box');
  assert.equal(enShopGrid[2][2], 'Day1 Item', 'Shopping export must sort Day 1 first');
  assert.equal(enShopGrid[3][2], 'Day3 Item', 'Shopping export must sort Day 3 second');
  assert.equal(enShopGrid[4][2], 'AnyDay Item', 'Shopping export must put unassigned day items last');
  xlCtx.language = 'zh';
  console.log('PASS: Master 3-Tab Excel Workbook 21-Bug Regression Suite + Days↔Shopping Link & EN/ZH Round-Trip');

  // 2k. Overview 6-Bucket Categories, Strict Itinerary-Only Mode, Clean Unused & Shopping Cleanup
  const storeSrcForBuckets = fs.readFileSync(path.join(ROOT, 'store.js'), 'utf8');
  const bucketSandbox = { console, Math, Date, Set, Map, Object, Array, String, Number, Boolean, RegExp };
  const bucketSnippet = storeSrcForBuckets.match(/const CATS = \{[\s\S]*?function getUsedSpotIds\(tr\) \{[\s\S]*?\n\}/);
  assert.ok(bucketSnippet, 'store.js must define CATS, OVERVIEW_BUCKETS, catBucketOf, catBucketColor, and getUsedSpotIds');
  vm.runInNewContext(bucketSnippet[0] + '\nglobalThis.__out = { CATS, OVERVIEW_BUCKETS, catBucketOf, catBucketColor, getUsedSpotIds };', bucketSandbox);
  const { CATS: bucketCats, OVERVIEW_BUCKETS: ovBuckets, catBucketOf: fnBucket, catBucketColor: fnBucketColor, getUsedSpotIds: fnUsed } = bucketSandbox.__out;
  assert.equal(ovBuckets.length, 6, 'Overview must have exactly 6 category buckets');
  for (const k of Object.keys(bucketCats)) {
    const bId = fnBucket(k);
    const bucket = ovBuckets.find(b => b.id === bId);
    assert.ok(bucket, `CATS key "${k}" must map to a valid Overview bucket (got "${bId}")`);
    assert.equal(bucketCats[k].color, bucket.color, `CATS["${k}"].color must match its bucket "${bId}" color`);
    assert.equal(fnBucketColor(k), bucket.color, `catBucketColor("${k}") must match bucket "${bId}" color`);
  }
  assert.equal(fnBucket('hobby'), 'shopping', 'Legacy hobby key must map to shopping bucket');
  assert.equal(fnBucket('fashion'), 'shopping', 'fashion must map to shopping bucket');
  assert.equal(fnBucket('train'), 'transport', 'train must map to transport bucket');
  assert.equal(fnBucket('base'), 'stay', 'base must map to stay bucket');
  assert.equal(fnBucket('food'), 'food', 'food must map to food bucket');
  const usedTest = fnUsed({ days: [{ id: 'd1', items: [{ spotId: 'sp1' }] }], spots: [{ id: 'sp1' }, { id: 'sp2', days: ['d1'] }] });
  assert.equal(usedTest.has('sp1'), true, 'Linked spot must be in getUsedSpotIds');
  assert.equal(usedTest.has('sp2'), false, 'Unlinked spot with stale spot.days must NOT be in getUsedSpotIds');

  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  assert.ok(!mainSrc.includes('winter-shops-patch'), 'src/main.js must not import winter-shops-patch.js');
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/location/winter-shops-patch.js')), 'winter-shops-patch.js must be deleted');

  const seedResearchSrc = fs.readFileSync(path.join(ROOT, 'seed-research.js'), 'utf8');
  const srCtx = {};
  vm.runInNewContext(seedResearchSrc + '\nglobalThis.applySeedPatches = applySeedPatches;', srCtx);
  const demoCheck = { id: 'trip-tokyo-kyoto-demo', spots: [{ id: 'fushimi_inari', lat: null, lon: null, days: ['d1'] }], days: [{ id: 'd1', items: [{ spotId: 'fushimi_inari' }] }] };
  srCtx.applySeedPatches(demoCheck);
  assert.equal(demoCheck.spots.length, 1, 'applySeedPatches must not auto-inject backup spots');
  assert.ok(Number.isFinite(demoCheck.spots[0].lat), 'applySeedPatches must still backfill coordinates for existing linked landmark spots');

  const fnSrc = fs.readFileSync(path.join(ROOT, 'src/location/find-nearby.js'), 'utf8');
  for (const forbidden of ['geo.findNearby', 'geo.searchPlaces', 'data-fn-backup', 'asBackup', 'fn-open-now', 'Saved backup', 'data-fn-dismiss', 'dayStopMarkers', 'scrollIntoView', 'fn-kw', 'fn-go', 'disc-gl-pin', 'fn-num', 'fn-day-strip']) {
    assert.ok(!fnSrc.includes(forbidden), `find-nearby.js must not contain "${forbidden}"`);
  }
  assert.ok(fnSrc.includes('fn-spots-icons') && fnSrc.includes('fn-spots-labels') && fnSrc.includes("'text-allow-overlap': false"), 'find-nearby.js must render MapLibre GPU category icon + auto-hiding floating label layers');
  assert.ok(fnSrc.includes('fn-deck') && fnSrc.includes('fn-view-seg') && fnSrc.includes('data-fn-target-day') && fnSrc.includes('data-fn-details'), 'find-nearby.js must include horizontal swipeable card deck, Cards/List toggle, inline target-day selector, and Details');
  assert.ok(fnSrc.includes('let radiusM = 0;'), 'find-nearby.js must default radius to All trip (0)');
  assert.ok(fnSrc.includes('bucketColor(item.cat)') && fnSrc.includes('bucketColor(it.cat)'), 'find-nearby.js must color pins and badges by 6-bucket color');

  const geoSrc = fs.readFileSync(path.join(ROOT, 'src/location/geo-engine.js'), 'utf8');
  for (const forbidden of ['OVERPASS_CLIENT_ENDPOINTS', 'photon.komoot.io', 'nominatim.openstreetmap.org', 'geocode.arcgis.com', 'export async function findNearby', 'export async function searchPlaces']) {
    assert.ok(!geoSrc.includes(forbidden), `geo-engine.js must not contain dead live-search code "${forbidden}"`);
  }

  const placesSrc = fs.readFileSync(path.join(ROOT, 'places.js'), 'utf8');
  assert.ok(placesSrc.includes('used.has(s.id)') && placesSrc.includes('catBucketOf(s.cat)'), 'places.js filteredSpots must filter strictly by used.has(s.id) and catBucketOf');
  assert.ok(!placesSrc.includes('window.recoHtml(') && !placesSrc.includes('window.drawRecoMarkers'), 'places.js must not render fashion reco box or dots on Overview');
  assert.ok(placesSrc.includes('place-day-pill') && placesSrc.includes('spotColor(tr, s, colorMode)'), 'placeRow must accept colorMode and show compact D# pills');

  const mapEnhSrc = fs.readFileSync(path.join(ROOT, 'map-enhancements.js'), 'utf8');
  for (const forbidden of ['Move to Backups', 'confirm(q)', 'day-shop-box', 'origRenderLegend', '__tpBackupSpotsForCatalog', 'fashion-guide', '#0e7490']) {
    assert.ok(!mapEnhSrc.includes(forbidden), `map-enhancements.js must not contain "${forbidden}"`);
  }
  assert.ok(mapEnhSrc.includes('cu-confirm-yes') && mapEnhSrc.includes('cu-confirm-no'), 'cleanUnusedSheet must use in-sheet two-step confirmation');
  assert.ok(mapEnhSrc.includes("tp:days-list-rendered"), 'renderDayBodyList must emit tp:days-list-rendered');

  const uxFixSrc = fs.readFileSync(path.join(ROOT, 'ux-feedback-fixes.js'), 'utf8');
  assert.ok(uxFixSrc.includes("tp:days-list-rendered"), 'ux-feedback-fixes.js must re-run enhanceDaysTab on tp:days-list-rendered');

  const dshopMod = await import('../src/shopping/day-store-chips.js');
  const dshopSrc = fs.readFileSync(path.join(ROOT, 'src/shopping/day-store-chips.js'), 'utf8');
  assert.ok(!dshopSrc.includes('setInterval('), 'day-store-chips.js must not poll with setInterval');
  assert.ok(!dshopSrc.includes('setTimeout(() => {}, 0)'), 'day-store-chips.js must not contain dead nested setTimeout');
  assert.ok(dshopSrc.includes('data-dshop-edit') && dshopSrc.includes('data-dshop-photo'), 'day-store-chips.js must expose Edit and 1-tap photo actions');
  assert.ok(dshopSrc.includes("tp:days-list-rendered"), 'day-store-chips.js must re-inject chips on tp:days-list-rendered');
  const prevWindow = globalThis.window;
  globalThis.window = { language: 'en' };
  const baseShopTr = { shopping: [{ id: 'sh1', dayId: 'd1', name: 'Matcha', jpName: '抹茶', store: 'Donki', qty: 1, estPrice: 500, estCur: 'JPY', imgUrl: 'data:image/jpeg;base64,AAAA1111ZZZZ' }] };
  const s0 = dshopMod.sigFor(baseShopTr, 'd1');
  const sName = dshopMod.sigFor({ shopping: [{ ...baseShopTr.shopping[0], name: 'Hojicha' }] }, 'd1');
  const sPrice = dshopMod.sigFor({ shopping: [{ ...baseShopTr.shopping[0], estPrice: 800 }] }, 'd1');
  const sImg = dshopMod.sigFor({ shopping: [{ ...baseShopTr.shopping[0], imgUrl: 'data:image/jpeg;base64,BBBB2222YYYY' }] }, 'd1');
  globalThis.window = prevWindow;
  assert.notEqual(s0, sName, 'sigFor must change when name changes');
  assert.notEqual(s0, sPrice, 'sigFor must change when estPrice changes');
  assert.notEqual(s0, sImg, 'sigFor must change when imgUrl content changes even at equal length');

  const sdmSrc = fs.readFileSync(path.join(ROOT, 'src/shopping/shop-day-memory.js'), 'utf8');
  assert.ok(!sdmSrc.includes('Day filter changed'), 'shop-day-memory.js must not emit leftover debug toast');
  assert.ok(!sdmSrc.includes('day-shop-box'), 'shop-day-memory.js must not reference removed .day-shop-box');

  const shopTabSrc = fs.readFileSync(path.join(ROOT, 'src/shopping/shopping-tab.js'), 'utf8');
  assert.ok(shopTabSrc.includes('export function resetShoppingUi') && shopTabSrc.includes('export function quickPickPhotoForItem'), 'shopping-tab.js must export resetShoppingUi and quickPickPhotoForItem');
  assert.ok(shopTabSrc.includes('SHOP_UI.clearedAt') && shopTabSrc.includes('!stores.includes(SHOP_UI.storeFilter)'), 'shopping-tab.js must reset/prune stale SHOP_UI filters');
  assert.ok(shopTabSrc.includes('tp:shop-rendered'), 'shopping-tab.js must emit tp:shop-rendered');
  console.log('PASS: Overview 6-Bucket Categories, Strict Itinerary-Only Mode, Clean Unused & Shopping Cleanup Suite');

  // 2l. Performance, Glitch Elimination, New Trip From Scratch & Trip Essentials Suite
  const mapUxV2Src = fs.readFileSync(path.join(ROOT, 'src/location/map-ux-v2.js'), 'utf8');
  assert.ok(!mapUxV2Src.includes('new MutationObserver'), 'map-ux-v2.js must not use whole-#app MutationObserver');
  assert.ok(mapUxV2Src.includes('tp:places-rendered'), 'map-ux-v2.js must sync via tp:places-rendered');

  const shopColSrc = fs.readFileSync(path.join(ROOT, 'src/shopping/shop-collapse.js'), 'utf8');
  assert.ok(!shopColSrc.includes('new MutationObserver'), 'shop-collapse.js must not use whole-#app MutationObserver');
  assert.ok(!shopColSrc.includes("addEventListener('scroll'"), 'shop-collapse.js must not attach global capture scroll listener');

  const storePerfSrc = fs.readFileSync(path.join(ROOT, 'store.js'), 'utf8');
  assert.ok(storePerfSrc.includes('flushDb(); }, 350)'), 'store.js must debounce flushDb to 350ms');
  assert.ok(storePerfSrc.includes('tp:save-state'), 'store.js must emit tp:save-state');
  assert.ok(storePerfSrc.includes('tr?.destination'), 'store.js geocode() must bias search by trip destination');

  const tufSrc = fs.readFileSync(path.join(ROOT, 'trip-ux-fixes.js'), 'utf8');
  assert.ok(tufSrc.includes('DEST_PRESETS') && tufSrc.includes('sheet-import-xlsx') && tufSrc.includes('companions'), 'trip-ux-fixes.js must provide 1-screen New Trip with destination chips, companions & Excel import');
  assert.ok(tufSrc.includes('diffDaysIso') && tufSrc.includes('convertTripCurrency'), 'trip-ux-fixes.js Edit Trip must support Shift Start Date and preserve FX conversion');

  const mePerfSrc = fs.readFileSync(path.join(ROOT, 'map-enhancements.js'), 'utf8');
  assert.ok(mePerfSrc.includes('tabScrollY') && mePerfSrc.includes('!mountedTabs.shop || tabDirty.shop'), 'map-enhancements.js must preserve per-tab scroll and guard Shop tab re-renders');
  assert.ok(mePerfSrc.includes('trip-save-pill') && mePerfSrc.includes('days-quickstart') && mePerfSrc.includes('day-quick-add') && mePerfSrc.includes('days-essentials-btn'), 'map-enhancements.js must include save pill, Quick-Start, inline Quick-Add & Essentials button');

  const essSrc = fs.readFileSync(path.join(ROOT, 'src/itinerary/trip-essentials.js'), 'utf8');
  assert.ok(essSrc.includes('export function openTripEssentialsSheet') && essSrc.includes('data-ess-copy'), 'trip-essentials.js must export openTripEssentialsSheet with 1-tap code copy');
  console.log('PASS: Performance, Glitch Fixes, New Trip From Scratch, Quick-Add & Trip Essentials Suite');

  // 2m. Partial & By-Deal Expense Settlement Suite
  const splitSrc = fs.readFileSync(path.join(ROOT, 'splitter.js'), 'utf8');
  assert.ok(splitSrc.includes('function dealSettlementFor') && splitSrc.includes('function payDealSheet'), 'splitter.js must implement dealSettlementFor and payDealSheet');
  assert.ok(splitSrc.includes('data-pay-deal') && splitSrc.includes('data-partial-tx') && splitSrc.includes('exp-bydeal-wrap') && splitSrc.includes('exp-batch-submit'), 'splitter.js must expose per-deal Pay/Partial, Partial transfer, and multi-deal batch settle');
  assert.ok(storePerfSrc.includes('s.dealAlloc') && storePerfSrc.includes('out.expenseId'), 'store.js must sanitize and FX-convert deal-linked settlements');
  const gestSrc = fs.readFileSync(path.join(ROOT, 'src/ui/one-handed-gestures.js'), 'utf8');
  assert.ok(gestSrc.includes('.disc-map') && gestSrc.includes('.maplibregl-map') && gestSrc.includes('.fn-deck'), 'one-handed-gestures.js must not dismiss sheet when swiping on Find Nearby map or card deck');
  console.log('PASS: Partial & By-Deal Expense Settlement + Find Nearby Gesture Guard Suite');
}

/* ==========================================================================
   STAGE 3: Dist Bundle, CSP & Workbox SW Integrity Checks
   ========================================================================== */
function runDistIntegrity() {
  step('3. Dist Bundle, CSP & Workbox SW Integrity Checks');

  const required = ['dist/index.html', 'dist/sw.js', 'dist/manifest.webmanifest', 'dist/exceljs.min.js'];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required build artifact: ${rel}`);
  }

  const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
  assert.ok(html.includes("child-src 'self' blob:"), 'CSP must allow child-src self blob: for MapLibre GL workers');
  assert.ok(html.includes("worker-src 'self' blob:"), 'CSP must allow worker-src self blob:');
  assert.ok(html.includes("connect-src 'self' data: blob:"), 'CSP must allow connect-src data: blob: for MapLibre GL v4');
  assert.ok(html.includes('https://apis.google.com'), 'CSP must allow Google Identity apis.google.com');
  assert.ok(html.includes("'wasm-unsafe-eval'"), "CSP must allow 'wasm-unsafe-eval' for Tesseract OCR");
  assert.ok(html.includes('frame-src'), 'CSP must declare frame-src for Firebase Auth');
  assert.ok(!/script-src[^;]*\*/.test(html), 'CSP script-src must not contain wildcard *');
  assert.ok(!/(?<!wasm-)unsafe-eval/.test(html), 'CSP must not allow unsafe-eval (except wasm-unsafe-eval)');
  assert.ok(!/assets\/manifest/.test(html), 'Manifest href must stay unhashed at root for PWA reliability');

  const xlsxSrc = fs.readFileSync(path.join(ROOT, 'xlsx.js'), 'utf8');
  assert.ok(!xlsxSrc.includes('vendor/exceljs.min.js'), 'xlsx.js must load root exceljs.min.js');
  const fbSrc = fs.readFileSync(path.join(ROOT, 'firebase-config.js'), 'utf8');
  assert.ok(!/measurementId\s*:/.test(fbSrc) && !/\bG-[A-Z0-9]+\b/.test(fbSrc), 'firebase-config.js must omit GA measurementId');

  const refs = [...html.matchAll(/(?:src|href)="([^"?#]+)/g)]
    .map((m) => m[1])
    .filter((u) => !/^https?:\/\//.test(u));
  for (const r of refs) {
    const rel = r.replace(/^\/trip_planner\//, '').replace(/^\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, 'dist', rel)), `Missing referenced dist asset: ${r}`);
  }

  const appCssSrc = fs.readFileSync(path.join(ROOT, 'src/ui/app-ios.css'), 'utf8');
  const importantCount = (appCssSrc.match(/!important/g) || []).length;
  assert.ok(importantCount <= 6, `src/ui/app-ios.css must keep !important <= 6, found ${importantCount}`);
  assert.equal((appCssSrc.match(/\.tp-pw-/g) || []).length, 0, 'Dead .tp-pw-* paywall CSS must be completely removed');
  for (const deadFile of ['src/ui/pro-paywall.js', 'src/ios/storekit-bridge.js', 'src/ui/assets/pro-horizon.webp', 'src/ui/assets/app-icon.webp']) {
    assert.equal(fs.existsSync(path.join(ROOT, deadFile)), false, `Unnecessary dead file must be deleted: ${deadFile}`);
  }
  const syncSrc = fs.readFileSync(path.join(ROOT, 'sync.js'), 'utf8');
  const localeSrc = fs.readFileSync(path.join(ROOT, 'locale.js'), 'utf8');
  assert.ok(!syncSrc.includes('6-character') && !localeSrc.includes('6-character') && !localeSrc.includes('6 位數分享碼'), 'Legacy 6-character share code strings must be retired');
  const fsRules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.ok(fsRules.includes('maxMembers') && fsRules.includes('match /receipts/{receiptId}'), 'firestore.rules must enforce maxMembers cap and receipts subcollection');

  const distAssetsDir = path.join(ROOT, 'dist/assets');
  const distCss = fs.existsSync(distAssetsDir)
    ? fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8')).join('\n')
    : '';
  assert.ok(/prefers-color-scheme:\s*dark/.test(distCss), 'Dist CSS bundle must include Dark Mode (@media (prefers-color-scheme: dark))');

  const sw = fs.readFileSync(path.join(ROOT, 'dist/sw.js'), 'utf8');
  assert.ok(sw.includes('tiles-gl-v2'), 'Workbox SW must use validated tiles-gl-v2 cache');
  assert.ok(sw.includes('tiles-style-v2'), 'Workbox SW must use StaleWhileRevalidate tiles-style-v2 cache');
  assert.ok(sw.includes('statuses:[200]') || sw.includes('statuses: [200]'), 'Workbox SW must restrict tile/CDN caching to HTTP 200');
  const assetFiles = fs.existsSync(distAssetsDir) ? fs.readdirSync(distAssetsDir) : [];
  assert.ok(assetFiles.some((f) => /^slowpoke-.*\.png$/.test(f)), 'Slowpoke splash icon asset must be bundled in dist/assets/');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.share_target?.params?.url, 'url', 'manifest.webmanifest must configure share_target');
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
  assert.ok(jsFiles.length >= 4, `Expected >= 4 split JS chunks in dist/assets, found ${jsFiles.length}`);
  const entryJs = jsFiles.find((f) => f.startsWith('index-') && f.endsWith('.js'));
  assert.ok(entryJs, 'Main index-*.js chunk must exist in dist/assets');
  const entryBytes = fs.statSync(path.join(distAssetsDir, entryJs)).size;
  assert.ok(entryBytes < 450 * 1024, `Main JS chunk ${entryJs} must be < 450 KB, got ${(entryBytes / 1024).toFixed(2)} KB`);
  console.log(`PASS: Dist assets (${refs.length}), strict MapLibre/Firebase CSP, unhashed manifest + share_target, Dark Mode CSS (!important=${importantCount}), ${jsFiles.length} JS chunks (entry ${(entryBytes / 1024).toFixed(1)} KB), slowpoke splash bundled.`);
}

/* ==========================================================================
   STAGE 4: Real Headless Browser E2E Regression Gate (Playwright + vite preview)
   ========================================================================== */
function detectChromeExecutable() {
  for (const cand of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(cand)) return cand;
  }
  return '';
}

function canRunPythonPlaywright() {
  const res = spawnSync('python3', ['-c', 'import playwright.sync_api'], { stdio: 'ignore' });
  return res.status === 0;
}

async function canRunNodePlaywright() {
  try {
    await import('playwright');
    return true;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function runNodePlaywrightE2E(baseUrl, chromePath) {
  const { chromium } = await import('playwright');
  const launchOpts = { headless: true };
  if (chromePath) launchOpts.executablePath = chromePath;
  const browser = await chromium.launch(launchOpts);
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => {
      if (!sessionStorage.getItem('__e2e_legacy_seeded')) {
        sessionStorage.setItem('__e2e_legacy_seeded', '1');
        localStorage.setItem('trip-companion-v3', JSON.stringify({
          version: 3,
          trips: [
            { id: 'trip-setouchi', name: 'Old Seed', currency: 'JPY', members: [{ id: 'm1', name: 'You' }], days: [], spots: [], expenses: [], settlements: [] },
            { id: 'trip-custom-e2e', name: 'User Sapporo Trip', currency: 'JPY', members: [{ id: 'm1', name: 'You' }], days: [{ id: 'ud1', date: '2026-11-01', title: 'Sapporo', place: 'Hokkaido', items: [] }], spots: [], expenses: [], settlements: [] }
          ]
        }));
      }
    });
    const page = await ctx.newPage();
    await page.route('**://overpass-api.de/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"elements":[]}'
    }));
    const errors = [];
    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`CONSOLE: ${m.text()}`);
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const splashInfo = await page.evaluate(() => {
      const img = document.querySelector('#app-launch-splash img.launch-icon');
      const r = img ? img.getBoundingClientRect() : null;
      return {
        hasSlowpokeSplash: Boolean(img && String(img.src || '').includes('slowpoke')),
        ratio: r && r.height > 0 ? r.width / r.height : 0,
        paywallUiCount: document.querySelectorAll('#tp-home-pro-row, #tp-pro-paywall').length
      };
    });
    assert.ok(!splashInfo.hasSlowpokeSplash || Math.abs(splashInfo.ratio - (216 / 86)) < 0.25, `Slowpoke splash icon must keep natural ~2.51 ratio, got ${splashInfo.ratio}`);
    assert.equal(splashInfo.paywallUiCount, 0, 'Paying UI / Pro upgrade row must not be rendered');
    await page.waitForSelector('.trip-row', { timeout: 8000 });
    assert.equal(await page.locator('#tp-home-pro-row, #tp-pro-paywall').count(), 0, 'Paying UI must stay hidden on Home');

    const mig = await page.evaluate(() => {
      const raw = localStorage.getItem('trip-companion-v3') || '';
      const parsed = JSON.parse(raw);
      return {
        ids: parsed.trips.map((t) => t.id),
        hasLegacy: raw.includes('trip-setouchi')
      };
    });
    assert.equal(mig.hasLegacy, false, 'Legacy trip-setouchi must be migrated away');
    assert.ok(mig.ids.includes('trip-tokyo-kyoto-demo'), 'Showcase trip must be present after migration');
    assert.ok(mig.ids.includes('trip-custom-e2e'), 'User trip must be preserved after migration');

    // Verify Firebase config & Sign In control on Home (without GA measurementId)
    const acctReady = await page.evaluate(() => ({
      hasCfg: Boolean(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && !window.FIREBASE_CONFIG.measurementId),
      hasSignIn: Boolean(document.getElementById('acct-in'))
    }));
    assert.equal(acctReady.hasCfg, true, 'window.FIREBASE_CONFIG must be present without measurementId');
    assert.equal(acctReady.hasSignIn, true, 'Google Sign-In button (#acct-in) must render on Home');

    // Vault card renders on Home alongside showcase trip; wrong passphrase rejects safely
    await page.waitForSelector('#tp-vault-card', { timeout: 5000 });
    await page.locator('#tp-vault-card').click();
    await page.waitForSelector('#tp-vault-pass-1', { timeout: 5000 });
    await page.locator('#tp-vault-pass-1').fill('wrong-passphrase');
    await page.locator('#tp-vault-submit').click();
    await page.waitForFunction(
      () => (document.getElementById('tp-vault-error')?.textContent || '').includes('Incorrect passphrase'),
      { timeout: 10000 }
    );
    await page.locator('#tp-vault-dialog button[type="button"]').last().click();
    await page.waitForSelector('#tp-vault-card', { timeout: 5000 });

    await page.locator('a.trip-link[href="#/trip/trip-tokyo-kyoto-demo/map"]').click();
    await page.waitForSelector('#map canvas.maplibregl-canvas', { timeout: 10000 });
    await page.waitForFunction(
      () => window.glMap && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17,
      { timeout: 12000 }
    );
    await page.waitForFunction(
      () => !document.querySelector('.map-shell')?.classList.contains('is-loading'),
      { timeout: 8000 }
    );

    const readMap = () => page.evaluate(() => {
      const m = window.glMap;
      const c = document.querySelector('#map canvas.maplibregl-canvas');
      const r = c ? c.getBoundingClientRect() : { width: 0, height: 0 };
      const feats = m?.getSource?.('trip-spots')?._data?.features || [];
      return {
        canvasW: Math.round(r.width),
        canvasH: Math.round(r.height),
        layerExists: Boolean(m?.getLayer?.('trip-spots-icons')),
        spotCount: feats.length,
        spotCardOpen: !document.getElementById('spot-card')?.hidden
      };
    });

    const initial = await readMap();
    assert.ok(initial.canvasW > 200 && initial.canvasH > 200, `Map canvas too small: ${JSON.stringify(initial)}`);
    assert.equal(initial.layerExists, true);
    assert.equal(initial.spotCount, 17);
    assert.equal(await page.locator('#map-style').count(), 0, 'Floating #map-style toggle must be removed');

    // Verify Edit-Lock blocks stop, trip, CSV, and Expense edits until unlocked
    const lockRes = await page.evaluate(() => {
      const tr = window.trip();
      const d0 = tr.days[0];
      const before = d0.items.length;
      window.__tpVault.toggleEditLock(tr.id);
      const bannerLocked = document.getElementById('tp-lock-banner')?.textContent || '';
      window.__tpApp.editStop(d0.id, d0.items[0].id);
      const stopSheetLocked = Boolean(document.getElementById('sheet')?.open);
      window.tripForm?.(tr);
      const tripSheetLocked = Boolean(document.getElementById('sheet')?.open);
      window.csvImportSheet?.(tr);
      const csvSheetLocked = Boolean(document.getElementById('sheet')?.open);
      window.expImportSheet?.(tr);
      const expSheetLocked = Boolean(document.getElementById('sheet')?.open);
      window.__tpApp.deleteStopWithUndo(d0.id, d0.items[0].id);
      const after = d0.items.length;
      window.__tpVault.toggleEditLock(tr.id);
      return {
        before, after, stopSheetLocked, tripSheetLocked, csvSheetLocked, expSheetLocked,
        bannerLocked, unlockedClean: !document.getElementById('tp-lock-banner')
      };
    });
    assert.ok(lockRes.bannerLocked.includes('Read-only'), `Expected read-only banner, got ${lockRes.bannerLocked}`);
    assert.equal(lockRes.stopSheetLocked, false, 'Locked trip must block stop editing');
    assert.equal(lockRes.tripSheetLocked, false, 'Locked trip must block trip editing');
    assert.equal(lockRes.csvSheetLocked, false, 'Locked trip must block CSV import');
    assert.equal(lockRes.expSheetLocked, false, 'Locked trip must block expense import');
    assert.equal(lockRes.after, lockRes.before, 'Locked trip must block stop deletion');
    assert.equal(lockRes.unlockedClean, true, 'Unlocking showcase trip must remove lock banner');

    // Verify Unified "+ Add place" (3 tabs, #sa-paste, Apple Maps link resolution), header Share, and Find Nearby single WebGL canvas
    await page.waitForSelector('.bar.trip-bar [data-trip-share]', { timeout: 5000 });
    await page.locator('#cat-legend [data-add-place]').click();
    await page.waitForSelector('#sa-paste', { timeout: 5000 });
    const addTabCount = await page.locator('#sheet .add-head .segment button[data-add-mode]').count();
    assert.equal(addTabCount, 3, `Unified Add Place must have 3 segmented tabs, got ${addTabCount}`);
    await page.locator('#sa-text').fill('https://maps.apple.com/?ll=35.6595,139.7004&q=Shibuya+Sky');
    await page.waitForFunction(
      () => (document.querySelector('#sa-out [data-sa-name="0"]')?.value || '').includes('Shibuya Sky'),
      { timeout: 6000 }
    );
    await page.locator('#sheet-close').click();

    await page.locator('#cat-legend [data-find]').click();
    await page.waitForSelector('#disc-map canvas.maplibregl-canvas', { timeout: 10000 });
    await page.evaluate(() => {
      window.__fnCanvas0 = document.querySelector('#disc-map canvas.maplibregl-canvas');
    });
    await page.locator('#sheet [data-fn-chip="food"]').click();
    await page.waitForTimeout(150);
    await page.locator('#sheet [data-fn-chip="sights"]').click();
    await page.waitForTimeout(150);
    const fnCheck = await page.evaluate(() => {
      const sheet = document.getElementById('sheet');
      const txt = sheet?.innerText || '';
      return {
        sameCanvas: document.querySelector('#disc-map canvas.maplibregl-canvas') === window.__fnCanvas0,
        hasOldChip: txt.includes('Pokémon & cards'),
        detailsCount: sheet ? sheet.querySelectorAll('details:not(.maplibregl-ctrl-attrib)').length : 0
      };
    });
    assert.equal(fnCheck.sameCanvas, true, 'Find Nearby must reuse a single persistent WebGL canvas across chip switches');
    assert.equal(fnCheck.hasOldChip, false, 'Find Nearby must not show deprecated Pokémon & cards chip');
    assert.equal(fnCheck.detailsCount, 0, 'Find Nearby must not use nested <details> accordions');
    await page.locator('#sheet-close').click();

    await page.locator('.bar.trip-bar [data-trip-menu]').click();
    await page.waitForSelector('#sheet[open] .menu', { timeout: 5000 });
    const menuCount = await page.locator('#sheet .menu button').count();
    assert.ok(menuCount <= 7, `Trip menu should stay streamlined (<= 7 items), got ${menuCount}`);
    await page.locator('#sheet .menu [data-act="io"]').click();
    await page.waitForSelector('#sheet[open] .menu [data-act="export"]', { timeout: 5000 });
    await page.locator('#sheet-close').click();

    // Left-click place row in Overview
    await page.locator('#place-list [data-open-place]').first().click();
    await page.waitForTimeout(300);
    const afterPlaceClick = await readMap();
    assert.equal(afterPlaceClick.layerExists, true);
    assert.equal(afterPlaceClick.spotCount, 17);
    assert.equal(afterPlaceClick.spotCardOpen, true);

    // Filter to Day 1
    await page.locator('#week-bar [data-pos="1"]').click();
    await page.waitForTimeout(300);
    const afterDay1 = await readMap();
    assert.equal(afterDay1.layerExists, true);
    assert.equal(afterDay1.spotCount, 5);

    // Switch to Days, left-click Day 2 & itinerary stop, click map chip back to Overview
    await page.locator('.tabbar a[href$="/days"]').click();
    await page.waitForSelector('[data-toggle-day="d2"]', { timeout: 5000 });
    await page.locator('[data-toggle-day="d2"]').click();
    await page.locator('#day-d2 .stop-row-btn').first().click();
    await page.locator('#day-d2 [data-focus-spot]').first().click();
    await page.waitForTimeout(500);
    const afterFocusFromDays = await readMap();
    assert.equal(afterFocusFromDays.layerExists, true);
    assert.equal(afterFocusFromDays.spotCount, 17);
    assert.equal(afterFocusFromDays.spotCardOpen, true);

    // Verify iOS 18 header, zero legacy FAB/pull-tab, and zero horizontal overflow
    const uiOverview = await page.evaluate(() => ({
      headerH: document.querySelector('.bar.trip-bar')?.getBoundingClientRect().height || 999,
      fabCount: document.querySelectorAll('.tp-fab-dock').length,
      pullTabCount: document.querySelectorAll('.hdr-pull-tab').length,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    }));
    assert.ok(uiOverview.headerH <= 68, `Trip header must be single compact row <= 68px, got ${uiOverview.headerH}`);
    assert.equal(uiOverview.fabCount, 0, 'Legacy .tp-fab-dock must not be mounted');
    assert.equal(uiOverview.pullTabCount, 0, 'Legacy .hdr-pull-tab must not be mounted');
    assert.ok(uiOverview.overflowX <= 0, `Overview overflowX must be <= 0, got ${uiOverview.overflowX}`);

    // Switch Overview -> Days -> Expenses -> Overview
    await page.locator('.tabbar a[href$="/days"]').click();
    await page.waitForTimeout(200);
    const daysCheck = await page.evaluate(() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      insertCount: document.querySelectorAll('[data-insert-day-after]').length,
      dayCardCount: document.querySelectorAll('section.day').length
    }));
    assert.ok(daysCheck.overflowX <= 0, `Days overflowX must be <= 0, got ${daysCheck.overflowX}`);
    assert.ok(daysCheck.dayCardCount >= 4 && daysCheck.insertCount >= 1, `Expected section.day and [data-insert-day-after] without #app MutationObserver, got ${JSON.stringify(daysCheck)}`);

    await page.locator('.tabbar a[href$="/expenses"]').click();
    await page.waitForSelector('.spend', { timeout: 5000 });
    const uiExpenses = await page.evaluate(() => ({
      spendTop: document.querySelector('.spend')?.getBoundingClientRect().top ?? 999,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    }));
    assert.ok(uiExpenses.spendTop <= 135, `Expenses .spend must sit cleanly below single header <= 135px, got ${uiExpenses.spendTop}`);
    assert.ok(uiExpenses.overflowX <= 0, `Expenses overflowX must be <= 0, got ${uiExpenses.overflowX}`);

    // Adversarial Expense checks: identity (no slot-0 hijack), Donut == Hero math, Yume ❤️ survives clicks, owner security
    const expAdv = await page.evaluate(() => {
      const tr = window.trip();
      const snap = structuredClone({ members: tr.members, expenses: tr.expenses, settlements: tr.settlements, shareId: tr.shareId, shareOwnerUid: tr.shareOwnerUid });
      const prevViewer = localStorage.getItem('tp_viewer_member_v1');
      localStorage.removeItem('tp_viewer_member_v1');

      // 1. Shared trip missing shareOwnerUid must NOT grant owner rights
      const orphanOwner = window.isTripOwner({ ...tr, shareId: 'ABCDE12345', shareOwnerUid: '' });

      // 2. Identity must NOT hijack members[0] (Kiko) when Toby is member[1] + orig preserved without rate
      const sanitizedOrig = window.sanitizeTrip({
        id: 't-orig', name: 'T', currency: 'HKD',
        days: [{ id: 'd1', date: '2026-10-16', items: [] }],
        members: [{ id: 'm1', name: 'Toby' }],
        spots: [],
        expenses: [{ id: 'eo1', name: 'Ramen', amount: 5200, category: 'Food', dayId: 'd1', paid: { m1: 5200 }, owed: { m1: 5200 }, orig: { amount: 1000, cur: 'JPY' } }],
        settlements: []
      });
      const origPreservedNoRate = Boolean(sanitizedOrig.expenses[0]?.orig?.cur === 'JPY' && sanitizedOrig.expenses[0]?.orig?.amount === 1000);

      tr.members = [
        { id: 'm-kiko', name: 'Kiko', email: '', uid: '', role: 'guest' },
        { id: 'm-toby', name: 'Toby', email: '', uid: '', role: 'guest' },
        { id: 'm-yume', name: 'Yume', email: '', uid: '', role: 'guest' }
      ];
      tr.expenses = [
        { id: 'e-adv-1', name: 'Legacy Hotel', amount: 300000, category: 'Hotel', dayId: '', paid: { 'm-toby': 300000 }, owed: { 'm-kiko': 100000, 'm-toby': 100000, 'm-yume': 100000 }, mode: 'equal', status: 'approved', orig: { amount: 150000, cur: 'HKD', rate: 0.02 }, created: 1000 }
      ];
      tr.settlements = [];
      window.renderExpensesTab();
      const whoAmIShown = Boolean(document.querySelector('.exp-whoami-card'));
      const kikoHijacked = (document.querySelector('.exp-person-list')?.innerText || '').includes('Kiko (You)');
      const firstBillTop = document.querySelector('.exp-item-card')?.getBoundingClientRect().top ?? 999;
      const floatingDockCount = document.querySelectorAll('.tp-thumb-dock').length;
      const shellPadBottom = parseFloat(getComputedStyle(document.querySelector('.exp-shell')).paddingBottom) || 0;

      // Claim Toby -> verify Hero sub row doesn't clip foreign currency chip -> switch to Insights
      document.querySelector('[data-claim-me="m-toby"]')?.click();
      const subRow = document.querySelector('.exp-hero-sub-row');
      const heroFxVisible = Boolean(document.querySelector('.exp-hero-fx-chip')?.textContent?.includes('HK$'));
      const heroSubClipped = subRow ? (subRow.scrollWidth > subRow.clientWidth + 2) : true;

      document.querySelector('[data-exp-subview="insights"]')?.click();
      document.querySelector('[data-chart-tab="person"]')?.click();
      const dupLensRailOnPeople = Boolean(document.querySelector('.exp-lens-rail'));
      const tobyPicked = (document.querySelector('.exp-person-list')?.innerText || '').includes('Toby (You)');
      const yumeHeartAfterClick = document.querySelector('.exp-person-list .tp-heart-owe')?.textContent || '';

      // Switch to Categories -> Donut total must match Hero total (¥3,000) even with legacy 'Hotel' category!
      document.querySelector('[data-chart-tab="category"]')?.click();
      const heroTxt = document.querySelector('.exp-hero-total')?.textContent || '';
      const donutTxt = document.querySelector('.exp-donut-center strong')?.textContent || '';

      // Switch to Daily -> unassigned expense must render Pre-trip bar with currency symbol
      document.querySelector('[data-chart-tab="day"]')?.click();
      const preBarEl = document.querySelector('[data-day-filter="__unsched__"]');
      const hasPreBar = Boolean(preBarEl);
      const dayValHasSym = Boolean(preBarEl?.querySelector('.exp-dbar-val')?.textContent?.includes('¥'));

      // Restore clean demo state
      Object.assign(tr, snap);
      if (prevViewer === null) localStorage.removeItem('tp_viewer_member_v1');
      else localStorage.setItem('tp_viewer_member_v1', prevViewer);
      document.querySelector('[data-chart-tab="person"]')?.click();
      document.querySelector('[data-exp-subview="ledger"]')?.click();
      window.renderExpensesTab();
      return { orphanOwner, origPreservedNoRate, whoAmIShown, kikoHijacked, tobyPicked, yumeHeartAfterClick, heroTxt, donutTxt, hasPreBar, dayValHasSym, firstBillTop, floatingDockCount, shellPadBottom, heroFxVisible, heroSubClipped, dupLensRailOnPeople };
    });
    assert.equal(expAdv.orphanOwner, false, `Shared trip missing shareOwnerUid must not be owner: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.origPreservedNoRate, true, `sanitizeTrip must preserve e.orig even without rate: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.floatingDockCount, 0, `Floating bottom dock must be removed in Option 1: ${JSON.stringify(expAdv)}`);
    assert.ok(expAdv.shellPadBottom >= 96, `Mobile .exp-shell must clear floating tabbar >= 96px, got ${expAdv.shellPadBottom}`);
    assert.ok(expAdv.firstBillTop < 560, `First bill must be visible above the fold on mobile, got ${expAdv.firstBillTop}`);
    assert.equal(expAdv.heroFxVisible, true, `Foreign currency chip must display in Hero: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.heroSubClipped, false, `Hero subtitle row must not clip text: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.dupLensRailOnPeople, false, `Duplicate .exp-lens-rail must not render above People list: ${JSON.stringify(expAdv)}`);
    assert.ok(expAdv.whoAmIShown && !expAdv.kikoHijacked && expAdv.tobyPicked, `Identity picker failed: ${JSON.stringify(expAdv)}`);
    assert.ok(expAdv.yumeHeartAfterClick.includes('❤️'), `Yume ❤️ balance did not survive click re-render: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.heroTxt, expAdv.donutTxt, `Donut total must equal Hero total: ${JSON.stringify(expAdv)}`);
    assert.equal(expAdv.hasPreBar && expAdv.dayValHasSym, true, `Daily Trend must include Pre-trip bar with currency symbol: ${JSON.stringify(expAdv)}`);

    await page.locator('#add-expense').click();
    await page.waitForSelector('#sheet[open] .cur-search', { timeout: 5000 });
    await page.locator('#sheet .cur-search').first().click();
    await page.waitForTimeout(100);
    const curCheck = await page.evaluate(() => {
      const dd = document.querySelector('#sheet .cur-dropdown:not([hidden])');
      const r = dd ? dd.getBoundingClientRect() : null;
      return { open: !!dd, width: r ? r.width : 0, fits: r ? (r.bottom <= window.innerHeight + 2 && r.top >= -2 && r.width >= 220) : false };
    });
    assert.ok(curCheck.open && curCheck.fits, `Currency dropdown clipped or failed to open: ${JSON.stringify(curCheck)}`);

    // Adversarial FX engine assertions: immediate conversion on switch (never stale 1:1), 0-decimal snap, inverse cache, rate formatting, convertTripCurrency
    const fxCheck = await page.evaluate(() => {
      const tr = window.trip();
      const origCur = tr.currency;
      window.fxSave('JPY', 'HKD', 0.052, '2026-12-14', false);
      window.fxSave('USD', 'HKD', 7.78, '2026-12-14', false);
      const invRate = window.fxLast('HKD', 'JPY')?.rate || 0;
      const jpySnap = window.fxToCents(100, 20.665, 'JPY');
      const vndFmt = window.fxFormatRate(0.0000394, 'VND', 'USD', 'US$');
      const convTrip = {
        currency: 'JPY', budget: 1000000,
        expenses: [{ id: 'ec1', amount: 1000000, paid: { m1: 1000000 }, owed: { m1: 500000, m2: 500000 } }],
        settlements: []
      };
      window.convertTripCurrency(convTrip, 'HKD', 0.052);
      const convOk = convTrip.currency === 'HKD' && convTrip.expenses[0].amount === 52000 && convTrip.expenses[0].owed.m1 === 26000;

      const amtIn = document.querySelector('#sheet [name=billAmount]');
      const curSel = document.querySelector('#sheet [name=billCur]');
      amtIn.value = '1000';
      amtIn.dispatchEvent(new Event('input', { bubbles: true }));
      curSel.value = origCur === 'HKD' ? 'JPY' : 'HKD';
      curSel.dispatchEvent(new Event('change', { bubbles: true }));
      const immFxCur = document.querySelector('#fx-cur')?.textContent || '';
      const immHidden = document.querySelector('#sheet [name=amount]')?.value || '';
      return { invOk: Math.abs(invRate - (1 / 0.052)) < 0.01, jpySnap, vndFmt, convOk, immFxCur, immHidden };
    });
    assert.ok(fxCheck.invOk && fxCheck.jpySnap === 206700 && fxCheck.vndFmt.includes('0.0394') && fxCheck.convOk, `FX core math failed: ${JSON.stringify(fxCheck)}`);
    assert.ok(fxCheck.immFxCur !== '—' && fxCheck.immHidden !== '1000.00', `FX immediate conversion left stale 1:1 amount: ${JSON.stringify(fxCheck)}`);
    await page.locator('#sheet-close').click();

    await page.locator('.tabbar a[href$="/map"]').click();
    await page.waitForTimeout(400);
    const afterTabs = await readMap();
    assert.equal(afterTabs.layerExists, true);
    assert.equal(afterTabs.spotCount, 17);

    // Dark Mode auto-switches map style cleanly and preserves all 17 pins, then restores Light Mode
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(
      () => {
        const m = window.glMap;
        if (!m || !m.getLayer('trip-spots-icons')) return false;
        if ((m.getSource('trip-spots')?._data?.features?.length || 0) !== 17) return false;
        if (document.querySelector('.map-shell')?.classList.contains('is-loading')) return false;
        const bg = m.getStyle?.()?.layers?.find((l) => l.type === 'background')?.paint?.['background-color'];
        return Boolean(m.getLayer('osm-raster-layer') || (bg && /12/.test(String(bg))));
      },
      { timeout: 12000 }
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(
      () => window.glMap && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17 && !document.querySelector('.map-shell')?.classList.contains('is-loading'),
      { timeout: 12000 }
    );

    // Full EN -> 中文 -> EN translation round-trip across Home, Overview, Days & Expenses
    await page.locator('.bar.trip-bar a.back').click();
    await page.waitForSelector('[data-lang="zh"]', { timeout: 5000 });
    await page.locator('[data-lang="zh"]').click();
    await page.waitForFunction(
      () => document.body.innerText.includes('東京・京都精選示範（4 日遊）'),
      { timeout: 5000 }
    );
    const zhHomeText = await page.locator('main.home').innerText();
    assert.ok(!/\b4 Days\b/.test(zhHomeText), 'Home day count must localize to Chinese');

    await page.locator('a.trip-link[href="#/trip/trip-tokyo-kyoto-demo/map"]').click();
    await page.waitForSelector('#place-list', { timeout: 5000 });
    const zhOverview = await page.evaluate(() => ({
      addPlace: document.querySelector('#cat-legend [data-add-place]')?.textContent || '',
      day1Chip: document.querySelector('#week-bar [data-pos="1"]')?.textContent || '',
      places: document.getElementById('place-list')?.innerText || ''
    }));
    assert.ok(zhOverview.addPlace.includes('新增地點'), `Expected localized add place chip, got ${zhOverview.addPlace}`);
    assert.ok(zhOverview.day1Chip.includes('週五'), `Expected localized Day 1 weekday tick, got ${zhOverview.day1Chip}`);
    assert.ok(zhOverview.places.includes('明治神宮'), 'Overview place list must render Traditional Chinese spot names');
    await page.locator('#week-bar [data-pos="1"]').click();
    const zhDay1Label = await page.locator('#slider-label').innerText();
    assert.ok(zhDay1Label.includes('第 1 天'), `Expected 第 1 天 slider label, got ${zhDay1Label}`);
    await page.locator('#week-bar [data-pos="0"]').click();

    await page.locator('.tabbar a[href$="/days"]').click();
    await page.waitForSelector('.day-num', { timeout: 5000 });
    const zhDaysText = await page.locator('main[data-panel="days"]').innerText();
    assert.ok(zhDaysText.includes('第 1 天'), 'Days tab must render 第 1 天');
    assert.ok(zhDaysText.includes('10月16日'), 'Days tab must keep full localized dates in 中文');
    assert.ok(zhDaysText.includes('澀谷、明治神宮與原宿'), 'Days tab must render localized day titles');
    assert.ok(!zhDaysText.includes('每日行程'), 'Days regex must not corrupt Day N into 每日行程');

    await page.locator('.tabbar a[href$="/expenses"]').click();
    await page.waitForSelector('.spend', { timeout: 5000 });
    const zhExpText = await page.locator('main[data-panel="expenses"]').innerText();
    assert.ok(zhExpText.includes('新宿 Hotel Groove 酒店（2 晚）'), 'Expenses tab must render localized HK expense names');
    assert.ok(zhExpText.includes('結算'), 'Expenses tab must render localized Settle up section');
    await page.locator('#settle').click();
    await page.waitForSelector('#sheet[open] .sum-table', { timeout: 5000 });
    const settleRect = await page.evaluate(() => ({
      wrapH: document.querySelector('#sheet .exp-table-wrap')?.getBoundingClientRect().height || 0,
      tableH: document.querySelector('#sheet .sum-table')?.getBoundingClientRect().height || 0,
      waBtnH: document.getElementById('settle-wa-all')?.getBoundingClientRect().height || 999
    }));
    assert.ok(settleRect.wrapH > 80 && settleRect.tableH > 80, `Settle .sum-table collapsed inside #sheet-body: ${JSON.stringify(settleRect)}`);
    assert.ok(settleRect.waBtnH <= 56, `Settle WhatsApp summary button wrapped onto 2 lines: ${JSON.stringify(settleRect)}`);
    await page.locator('#sheet-close').click();

    // Regression: itemForm listener leak + currency dropdown non-clipping + Days Expand all + Scrolled focusSpot
    await page.locator('.tabbar a[href$="/days"]').click();
    await page.waitForSelector('#exp-all', { timeout: 5000 });
    await page.locator('#exp-all').click();
    await page.waitForTimeout(120);
    await page.locator('[data-toggle-day="d1"]').click();
    await page.waitForTimeout(120);
    const openAfterToggle = await page.locator('section.day.open').count();
    assert.ok(openAfterToggle >= 3, `Expand all must keep other days open when toggling one day, got ${openAfterToggle}`);

    await page.evaluate(() => {
      const tr = window.trip();
      window.__tpApp.editStop(tr.days[0].id, tr.days[0].items[0].id);
    });
    await page.waitForSelector('#sheet[open] #place-pick', { timeout: 5000 });
    await page.locator('#sheet-close').click();
    await page.locator('.tabbar a[href$="/expenses"]').click();
    await page.waitForSelector('#add-expense', { timeout: 5000 });
    await page.locator('#add-expense').click();
    await page.waitForSelector('#sheet[open] .cur-search', { timeout: 5000 });
    await page.locator('#sheet .cur-search').first().click();
    await page.waitForTimeout(100);
    const curRectCheck = await page.evaluate(() => {
      const dd = document.querySelector('#sheet .cur-dropdown:not([hidden])');
      const r = dd ? dd.getBoundingClientRect() : null;
      return { open: Boolean(dd), fitsViewport: r ? r.bottom <= window.innerHeight + 2 && r.top >= -2 : false };
    });
    assert.equal(curRectCheck.open, true, 'Currency dropdown must open cleanly');
    assert.equal(curRectCheck.fitsViewport, true, `Currency dropdown must stay inside viewport: ${JSON.stringify(curRectCheck)}`);
    await page.locator('#sheet-close').click();

    await page.locator('.bar.trip-bar a.back').click();
    await page.waitForSelector('[data-lang="en"]', { timeout: 5000 });
    await page.locator('[data-lang="en"]').click();
    await page.waitForFunction(
      () => document.body.innerText.includes('Tokyo & Kyoto Showcase (4 Days)'),
      { timeout: 5000 }
    );

    // Native Hong Kong (zh-HK) auto-detection on fresh load
    const ctxHk = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-HK', serviceWorkers: 'block' });
    try {
      const pageHk = await ctxHk.newPage();
      await pageHk.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await pageHk.waitForSelector('.trip-row', { timeout: 8000 });
      const hkAuto = await pageHk.evaluate(() => ({
        lang: document.documentElement.lang,
        text: document.body.innerText
      }));
      assert.equal(hkAuto.lang, 'zh-HK', `Expected html[lang="zh-HK"] on zh-HK locale, got ${hkAuto.lang}`);
      assert.ok(hkAuto.text.includes('我的旅程') && hkAuto.text.includes('東京・京都精選示範（4 日遊）'), 'Fresh zh-HK load must auto-detect Hong Kong Traditional Chinese');
    } finally {
      await ctxHk.close();
    }

    // Automatic OSM raster fallback when OpenFreeMap is blocked (fresh context with SW blocked)
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    try {
      const page2 = await ctx2.newPage();
      await page2.route('**://tiles.openfreemap.org/**', (route) => route.abort());
      await page2.goto(`${baseUrl}#/trip/trip-tokyo-kyoto-demo/map`, { waitUntil: 'domcontentloaded' });
      await page2.waitForFunction(
        () => window.glMap && window.glMap.getLayer('osm-raster-layer') && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17,
        { timeout: 12000 }
      );
    } finally {
      await ctx2.close();
    }

    assert.equal(errors.length, 0, `Unexpected browser errors:\n${errors.join('\n')}`);
    console.log('PASS: Node Playwright E2E (Firebase config, streamlined menus, Dark Mode map, EN↔ZH round-trip, HK auto-detect, zero sheet leaks, OSM fallback, 0 errors)');
  } finally {
    await browser.close();
  }
}

function runPythonPlaywrightE2E(baseUrl, chromePath) {
  const pyScript = `
import os, re, sys, time
from playwright.sync_api import sync_playwright

base_url = os.environ["VERIFY_BASE_URL"]
chrome_path = os.environ.get("VERIFY_CHROME_PATH", "")

with sync_playwright() as p:
    launch_opts = {"headless": True}
    if chrome_path:
        launch_opts["executable_path"] = chrome_path
    browser = p.chromium.launch(**launch_opts)
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script("""(() => {
      if (!sessionStorage.getItem('__e2e_legacy_seeded')) {
        sessionStorage.setItem('__e2e_legacy_seeded', '1');
        localStorage.setItem('trip-companion-v3', JSON.stringify({
          version: 3,
          trips: [
            { id: 'trip-setouchi', name: 'Old Seed', currency: 'JPY', members: [{id:'m1',name:'You'}], days: [], spots: [], expenses: [], settlements: [] },
            { id: 'trip-custom-e2e', name: 'User Sapporo Trip', currency: 'JPY', members: [{id:'m1',name:'You'}], days: [{id:'ud1', date:'2026-11-01', title:'Sapporo', place:'Hokkaido', items:[]}], spots: [], expenses: [], settlements: [] }
          ]
        }));
      }
    })();""")
    page = ctx.new_page()
    page.route("**://overpass-api.de/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"elements":[]}'))
    errors = []
    page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
    page.on("console", lambda m: errors.append(f"CONSOLE: {m.text}") if m.type == "error" else None)

    page.goto(base_url, wait_until="domcontentloaded")
    splash_info = page.evaluate("""() => {
      const img = document.querySelector('#app-launch-splash img.launch-icon');
      const r = img ? img.getBoundingClientRect() : null;
      return {
        hasSlowpokeSplash: !!(img && String(img.src || '').includes('slowpoke')),
        ratio: r && r.height > 0 ? r.width / r.height : 0
      };
    }""")
    assert (not splash_info["hasSlowpokeSplash"]) or abs(splash_info["ratio"] - (216 / 86)) < 0.25, f"Slowpoke splash ratio compressed: {splash_info}"
    page.wait_for_selector(".trip-row", timeout=8000)
    assert page.locator("#tp-home-pro-row, #tp-pro-paywall").count() == 0, "Paying UI / Pro upgrade row must not appear on Home"

    mig = page.evaluate("""() => {
      const raw = localStorage.getItem('trip-companion-v3') || '';
      const parsed = JSON.parse(raw);
      return { ids: parsed.trips.map(t => t.id), hasLegacy: raw.includes('trip-setouchi') };
    }""")
    assert not mig["hasLegacy"], f"Legacy seed still in localStorage: {mig}"
    assert "trip-tokyo-kyoto-demo" in mig["ids"], f"Missing showcase trip: {mig}"
    assert "trip-custom-e2e" in mig["ids"], f"Lost custom user trip: {mig}"

    acct = page.evaluate("""() => ({
      hasCfg: !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && !window.FIREBASE_CONFIG.measurementId),
      hasSignIn: !!document.getElementById('acct-in')
    })""")
    assert acct["hasCfg"] and acct["hasSignIn"], f"Firebase Sign-In unavailable on Home: {acct}"

    page.wait_for_selector('#tp-vault-card', timeout=5000)
    page.locator('#tp-vault-card').click()
    page.wait_for_selector('#tp-vault-pass-1', timeout=5000)
    page.locator('#tp-vault-pass-1').fill('wrong-passphrase')
    page.locator('#tp-vault-submit').click()
    page.wait_for_function("() => (document.getElementById('tp-vault-error')?.textContent || '').includes('Incorrect passphrase')", timeout=10000)
    page.locator('#tp-vault-dialog button[type="button"]').last.click()
    page.wait_for_selector('#tp-vault-card', timeout=5000)

    page.locator('a.trip-link[href="#/trip/trip-tokyo-kyoto-demo/map"]').click()
    page.wait_for_selector('#map canvas.maplibregl-canvas', timeout=10000)
    page.wait_for_function("() => window.glMap && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17", timeout=12000)
    page.wait_for_function("() => !document.querySelector('.map-shell')?.classList.contains('is-loading')", timeout=8000)

    def read_map():
        return page.evaluate("""() => {
          const m = window.glMap;
          const c = document.querySelector('#map canvas.maplibregl-canvas');
          const r = c ? c.getBoundingClientRect() : { width: 0, height: 0 };
          const feats = m?.getSource?.('trip-spots')?._data?.features || [];
          return {
            canvasW: Math.round(r.width),
            canvasH: Math.round(r.height),
            layerExists: !!m?.getLayer?.('trip-spots-icons'),
            spotCount: feats.length,
            spotCardOpen: !document.getElementById('spot-card')?.hidden
          };
        }""")

    s0 = read_map()
    assert s0["canvasW"] > 200 and s0["canvasH"] > 200, f"Map canvas too small: {s0}"
    assert s0["layerExists"] and s0["spotCount"] == 17, f"Initial pins failed: {s0}"
    assert page.locator('#map-style').count() == 0, "Floating #map-style toggle must be removed"

    lock_res = page.evaluate("""() => {
      const tr = window.trip();
      const d0 = tr.days[0];
      const before = d0.items.length;
      window.__tpVault.toggleEditLock(tr.id);
      const bannerLocked = document.getElementById('tp-lock-banner')?.textContent || '';
      window.__tpApp.editStop(d0.id, d0.items[0].id);
      const stopLocked = !!document.getElementById('sheet')?.open;
      window.tripForm?.(tr);
      const tripLocked = !!document.getElementById('sheet')?.open;
      window.csvImportSheet?.(tr);
      const csvLocked = !!document.getElementById('sheet')?.open;
      window.expImportSheet?.(tr);
      const expLocked = !!document.getElementById('sheet')?.open;
      window.__tpApp.deleteStopWithUndo(d0.id, d0.items[0].id);
      const after = d0.items.length;
      window.__tpVault.toggleEditLock(tr.id);
      return { before, after, stopLocked, tripLocked, csvLocked, expLocked, bannerLocked, unlockedClean: !document.getElementById('tp-lock-banner') };
    }""")
    assert "Read-only" in lock_res["bannerLocked"], f"Expected read-only banner: {lock_res}"
    assert not lock_res["stopLocked"] and not lock_res["tripLocked"] and not lock_res["csvLocked"] and not lock_res["expLocked"], f"Locked trip failed to block edits: {lock_res}"
    assert lock_res["after"] == lock_res["before"], f"Locked trip must block stop deletion: {lock_res}"
    assert lock_res["unlockedClean"], f"Unlocking showcase trip must remove lock banner: {lock_res}"

    page.wait_for_selector('.bar.trip-bar [data-trip-share]', timeout=5000)
    page.locator('#cat-legend [data-add-place]').click()
    page.wait_for_selector('#sa-paste', timeout=5000)
    assert page.locator('#sheet .add-head .segment button[data-add-mode]').count() == 3, "Unified Add Place must have 3 segmented tabs"
    page.locator('#sa-text').fill('https://maps.apple.com/?ll=35.6595,139.7004&q=Shibuya+Sky')
    page.wait_for_function("""() => (document.querySelector('#sa-out [data-sa-name]')?.value || '').includes('Shibuya Sky')""", timeout=6000)
    page.locator('#sheet-close').click()

    page.locator('#cat-legend [data-find]').click()
    page.wait_for_selector('#disc-map canvas.maplibregl-canvas', timeout=10000)
    page.evaluate("() => { window.__fnCanvas0 = document.querySelector('#disc-map canvas.maplibregl-canvas'); }")
    page.locator('#sheet [data-fn-chip="food"]').click()
    time.sleep(0.15)
    page.locator('#sheet [data-fn-chip="sights"]').click()
    time.sleep(0.15)
    fn_check = page.evaluate("""() => {
      const sheet = document.getElementById('sheet');
      const txt = sheet?.innerText || '';
      return {
        sameCanvas: document.querySelector('#disc-map canvas.maplibregl-canvas') === window.__fnCanvas0,
        hasOldChip: txt.includes('Pokémon & cards'),
        detailsCount: sheet ? sheet.querySelectorAll('details:not(.maplibregl-ctrl-attrib)').length : 0
      };
    }""")
    assert fn_check["sameCanvas"], f"Find Nearby must reuse single WebGL canvas: {fn_check}"
    assert not fn_check["hasOldChip"], f"Find Nearby must not show Pokémon & cards chip: {fn_check}"
    assert fn_check["detailsCount"] == 0, f"Find Nearby must not use <details>: {fn_check}"
    page.locator('#sheet-close').click()

    page.locator('.bar.trip-bar [data-trip-menu]').click()
    page.wait_for_selector('#sheet[open] .menu', timeout=5000)
    assert page.locator('#sheet .menu button').count() <= 7, "Trip menu must stay <= 7 items"
    page.locator('#sheet .menu [data-act="io"]').click()
    page.wait_for_selector('#sheet[open] .menu [data-act="export"]', timeout=5000)
    page.locator('#sheet-close').click()

    # Left-click place row in Overview after scrolling down -> must scroll map & docked spot-card with notes into view
    page.evaluate("() => window.scrollTo(0, 700)")
    time.sleep(0.15)
    page.locator('#place-list [data-open-place]').last.click()
    time.sleep(0.5)
    s1 = read_map()
    assert s1["layerExists"] and s1["spotCount"] == 17 and s1["spotCardOpen"], f"Place click failed: {s1}"
    card_vis = page.evaluate("""() => {
      const c = document.getElementById('spot-card');
      const r = c ? c.getBoundingClientRect() : null;
      const mapEl = document.getElementById('map');
      const mr = mapEl ? mapEl.getBoundingClientRect() : null;
      const note = c?.querySelector('.spot-note');
      const noteDisp = note ? getComputedStyle(note).display : 'none';
      return {
        top: r ? Math.round(r.top) : -999,
        bottom: r ? Math.round(r.bottom) : -999,
        mapBottom: mr ? Math.round(mr.bottom) : 999,
        noteVisible: !note || noteDisp !== 'none'
      };
    }""")
    assert card_vis["bottom"] > 80 and card_vis["top"] < 844 and card_vis["noteVisible"], f"Spot card offscreen or note hidden: {card_vis}"
    assert card_vis["top"] >= card_vis["mapBottom"] - 2, f"Spot card must not cover #map canvas: {card_vis}"

    page.locator('#week-bar [data-pos="1"]').click()
    time.sleep(0.35)
    s2 = read_map()
    assert s2["layerExists"] and s2["spotCount"] == 5, f"Day 1 filter failed: {s2}"

    page.locator('.tabbar a[href$="/days"]').click()
    page.wait_for_selector('[data-toggle-day="d2"]', timeout=5000)
    page.locator('[data-toggle-day="d2"]').click()
    page.locator('#day-d2 .stop-row-btn').first.click()
    page.locator('#day-d2 [data-focus-spot]').first.click()
    time.sleep(0.5)
    s3 = read_map()
    assert s3["layerExists"] and s3["spotCount"] == 17 and s3["spotCardOpen"], f"Focus from Days failed: {s3}"

    ui_overview = page.evaluate("""() => ({
      headerH: document.querySelector('.bar.trip-bar')?.getBoundingClientRect().height || 999,
      fabCount: document.querySelectorAll('.tp-fab-dock').length,
      pullTabCount: document.querySelectorAll('.hdr-pull-tab').length,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    })""")
    assert ui_overview["headerH"] <= 68, f"Header too tall: {ui_overview}"
    assert ui_overview["fabCount"] == 0, f"Unexpected FAB dock: {ui_overview}"
    assert ui_overview["pullTabCount"] == 0, f"Unexpected pull-tab: {ui_overview}"
    assert ui_overview["overflowX"] <= 0, f"Overview horizontal overflow: {ui_overview}"

    page.locator('.tabbar a[href$="/days"]').click()
    time.sleep(0.2)
    days_check = page.evaluate("""() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      insertCount: document.querySelectorAll('[data-insert-day-after]').length,
      dayCardCount: document.querySelectorAll('section.day').length
    })""")
    assert days_check["overflowX"] <= 0, f"Days horizontal overflow: {days_check}"
    assert days_check["dayCardCount"] >= 4 and days_check["insertCount"] >= 1, f"Expected section.day and [data-insert-day-after]: {days_check}"

    # Days Expand all must stay open when toggling one day
    page.locator('#exp-all').click()
    time.sleep(0.15)
    page.locator('[data-toggle-day="d1"]').click()
    time.sleep(0.15)
    assert page.locator('section.day.open').count() >= 3, "Expand all collapsed other days on single toggle"

    # P0 itemForm listener leak regression + currency dropdown non-clipping
    page.evaluate("() => { const tr = window.trip(); window.__tpApp.editStop(tr.days[0].id, tr.days[0].items[0].id); }")
    page.wait_for_selector('#sheet[open] #place-pick', timeout=5000)
    page.locator('#sheet-close').click()

    page.locator('.tabbar a[href$="/expenses"]').click()
    page.wait_for_selector('.spend', timeout=5000)
    ui_expenses = page.evaluate("""() => ({
      spendTop: document.querySelector('.spend')?.getBoundingClientRect().top ?? 999,
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      hasBell: !!document.getElementById('trip-activity-btn'),
      prettyCode: window.formatShareCode?.('K7M9P2X4Q8'),
      extractedUrlCode: window.extractShareCode?.('https://kfngtoby.github.io/trip_planner/#/join/K7M9P-2X4Q8')
    })""")
    assert ui_expenses["spendTop"] <= 135, f"Expenses spend header pushed down: {ui_expenses}"
    assert ui_expenses["overflowX"] <= 0, f"Expenses horizontal overflow: {ui_expenses}"
    assert ui_expenses["hasBell"], f"Activity Bell (#trip-activity-btn) missing in trip header: {ui_expenses}"
    assert ui_expenses["prettyCode"] == "K7M9P-2X4Q8" and ui_expenses["extractedUrlCode"] == "K7M9P2X4Q8", f"10-char share code helpers failed: {ui_expenses}"

    # Verify Per-Person Lens, 3-Mode Interactive Graphs, Expandable Per-Bill Matrix, Entity Merge & Owner Approval Gate
    exp_cockpit = page.evaluate("""() => {
      const tr = window.trip();
      // 1. Entity-level merge test: concurrent stop + expense from two peers both survive
      const peerA = structuredClone(tr);
      const peerB = structuredClone(tr);
      peerA.days[0].items.push({ id: 'i-merge-a', time: '21:30', title: 'Late Ramen', note: '', spotId: '', updatedAt: Date.now() });
      peerB.expenses.push({ id: 'e-merge-b', name: 'Peer B Taxi', amount: 1800, category: 'Transport', dayId: peerB.days[0].id, paid: { [peerB.members[0].id]: 1800 }, owed: { [peerB.members[0].id]: 1800 }, mode: 'equal', status: 'approved', created: Date.now(), updatedAt: Date.now() });
      const merged = window.mergeSharedTrip(peerA, peerB);
      const mergeSurvived = merged.days[0].items.some(x => x.id === 'i-merge-a') && merged.expenses.some(x => x.id === 'e-merge-b');

      // 2. Owner Approval gate: pending expense excluded from official tripTotal until approved
      const baseTotal = window.tripTotal(tr);
      const m0 = tr.members[0].id;
      tr.expenses.push({
        id: 'e-pend-test',
        name: 'Pending Izakaya',
        amount: 5000,
        category: 'Food',
        dayId: tr.days[0].id,
        paid: { [m0]: 5000 },
        owed: { [m0]: 5000 },
        mode: 'equal',
        status: 'pending',
        submittedBy: 'ken@gmail.com',
        created: Date.now()
      });
      window.renderExpensesTab();
      const totalWhilePending = window.tripTotal(tr);
      const hasApprovalBanner = !!document.querySelector('.exp-approval-box');
      document.getElementById('exp-approve-all')?.click();
      const totalAfterApprove = window.tripTotal(tr);
      // Clean up synthetic test expense so downstream ZH demo assertions see clean demo data
      tr.expenses = tr.expenses.filter(x => x.id !== 'e-pend-test');
      window.renderExpensesTab();
      return { mergeSurvived, baseTotal, totalWhilePending, hasApprovalBanner, totalAfterApprove };
    }""")
    assert exp_cockpit["mergeSurvived"], f"Entity-level merge lost concurrent changes: {exp_cockpit}"
    assert exp_cockpit["totalWhilePending"] == exp_cockpit["baseTotal"] and exp_cockpit["hasApprovalBanner"], f"Pending expense leaked into approved total before Owner approval: {exp_cockpit}"
    assert exp_cockpit["totalAfterApprove"] == exp_cockpit["baseTotal"] + 5000, f"Owner Approve All failed to update total: {exp_cockpit}"

    # Verify Option 1 Ledger-First (bills visible on screen 1, zero floating bottom dock), then switch to Insights for graphs
    first_fold = page.evaluate("""() => ({
      firstBillTop: document.querySelector('.exp-item-card')?.getBoundingClientRect().top ?? 999,
      floatingDockCount: document.querySelectorAll('.tp-thumb-dock').length
    })""")
    assert first_fold["floatingDockCount"] == 0, f"Floating bottom dock must be removed in Option 1: {first_fold}"
    assert first_fold["firstBillTop"] < 560, f"First bill must be visible above the fold on mobile: {first_fold}"

    page.locator('.exp-row[data-toggle-exp]').first.click()
    page.wait_for_selector('.exp-expand-panel .exp-split-matrix', timeout=3000)

    # Switch to Insights subview -> Category Ring -> Daily Trend -> Person Lens
    page.locator('[data-exp-subview="insights"]').click()
    page.locator('[data-chart-tab="category"]').click()
    page.wait_for_selector('.exp-donut-svg', timeout=3000)
    page.locator('[data-chart-tab="day"]').click()
    page.wait_for_selector('.exp-day-bars', timeout=3000)
    page.locator('.exp-lens-rail [data-person-lens]:not([data-person-lens="all"])').first.click()
    page.wait_for_selector('.exp-ps-kpis', timeout=3000)
    page.locator('.exp-lens-rail [data-person-lens="all"]').click()

    # Adversarial Expense checks: no slot-0 hijack, Donut == Hero math, Yume ❤️ survives clicks, Pre-trip bar w/ symbol, zero Hero clip, bottom clearance, orig preservation
    exp_adv = page.evaluate("""() => {
      const tr = window.trip();
      const snap = structuredClone({ members: tr.members, expenses: tr.expenses, settlements: tr.settlements, shareId: tr.shareId, shareOwnerUid: tr.shareOwnerUid });
      const prevViewer = localStorage.getItem('tp_viewer_member_v1');
      localStorage.removeItem('tp_viewer_member_v1');
      const orphanOwner = window.isTripOwner({ ...tr, shareId: 'ABCDE12345', shareOwnerUid: '' });
      const sanitizedOrig = window.sanitizeTrip({
        id: 't-orig', name: 'T', currency: 'HKD',
        days: [{ id: 'd1', date: '2026-10-16', items: [] }],
        members: [{ id: 'm1', name: 'Toby' }],
        spots: [],
        expenses: [{ id: 'eo1', name: 'Ramen', amount: 5200, category: 'Food', dayId: 'd1', paid: { m1: 5200 }, owed: { m1: 5200 }, orig: { amount: 1000, cur: 'JPY' } }],
        settlements: []
      });
      const origPreservedNoRate = Boolean(sanitizedOrig.expenses[0]?.orig?.cur === 'JPY' && sanitizedOrig.expenses[0]?.orig?.amount === 1000);
      tr.members = [
        { id: 'm-kiko', name: 'Kiko', email: '', uid: '', role: 'guest' },
        { id: 'm-toby', name: 'Toby', email: '', uid: '', role: 'guest' },
        { id: 'm-yume', name: 'Yume', email: '', uid: '', role: 'guest' }
      ];
      tr.expenses = [
        { id: 'e-adv-1', name: 'Legacy Hotel', amount: 300000, category: 'Hotel', dayId: '', paid: { 'm-toby': 300000 }, owed: { 'm-kiko': 100000, 'm-toby': 100000, 'm-yume': 100000 }, mode: 'equal', status: 'approved', orig: { amount: 150000, cur: 'HKD', rate: 0.02 }, created: 1000 }
      ];
      tr.settlements = [];
      window.renderExpensesTab();
      const whoAmIShown = Boolean(document.querySelector('.exp-whoami-card'));
      const kikoHijacked = (document.querySelector('.exp-person-list')?.innerText || '').includes('Kiko (You)');
      const shellPadBottom = parseFloat(getComputedStyle(document.querySelector('.exp-shell')).paddingBottom) || 0;
      // Claim Toby -> verify Hero sub row doesn't clip foreign currency chip -> switch to Insights
      document.querySelector('[data-claim-me="m-toby"]')?.click();
      const subRow = document.querySelector('.exp-hero-sub-row');
      const heroFxVisible = Boolean(document.querySelector('.exp-hero-fx-chip')?.textContent?.includes('HK$'));
      const heroSubClipped = subRow ? (subRow.scrollWidth > subRow.clientWidth + 2) : true;
      document.querySelector('[data-exp-subview="insights"]')?.click();
      document.querySelector('[data-chart-tab="person"]')?.click();
      const dupLensRailOnPeople = Boolean(document.querySelector('.exp-lens-rail'));
      const tobyPicked = (document.querySelector('.exp-person-list')?.innerText || '').includes('Toby (You)');
      const yumeHeartAfterClick = document.querySelector('.exp-person-list .tp-heart-owe')?.textContent || '';
      document.querySelector('[data-chart-tab="category"]')?.click();
      const heroTxt = document.querySelector('.exp-hero-total')?.textContent || '';
      const donutTxt = document.querySelector('.exp-donut-center strong')?.textContent || '';
      document.querySelector('[data-chart-tab="day"]')?.click();
      const preBarEl = document.querySelector('[data-day-filter="__unsched__"]');
      const hasPreBar = Boolean(preBarEl);
      const dayValHasSym = Boolean(preBarEl?.querySelector('.exp-dbar-val')?.textContent?.includes('¥'));
      Object.assign(tr, snap);
      if (prevViewer === null) localStorage.removeItem('tp_viewer_member_v1');
      else localStorage.setItem('tp_viewer_member_v1', prevViewer);
      document.querySelector('[data-chart-tab="person"]')?.click();
      document.querySelector('[data-exp-subview="ledger"]')?.click();
      window.renderExpensesTab();
      return { orphanOwner, origPreservedNoRate, whoAmIShown, kikoHijacked, tobyPicked, yumeHeartAfterClick, heroTxt, donutTxt, hasPreBar, dayValHasSym, shellPadBottom, heroFxVisible, heroSubClipped, dupLensRailOnPeople };
    }""")
    assert exp_adv["orphanOwner"] is False, f"Shared trip missing shareOwnerUid must not be owner: {exp_adv}"
    assert exp_adv["origPreservedNoRate"] is True, f"sanitizeTrip must preserve e.orig without rate: {exp_adv}"
    assert exp_adv["shellPadBottom"] >= 96, f"Mobile .exp-shell must clear floating tabbar >= 96px: {exp_adv}"
    assert exp_adv["heroFxVisible"] and not exp_adv["heroSubClipped"], f"Hero FX chip missing or clipped: {exp_adv}"
    assert exp_adv["dupLensRailOnPeople"] is False, f"Duplicate .exp-lens-rail rendered above People list: {exp_adv}"
    assert exp_adv["whoAmIShown"] and not exp_adv["kikoHijacked"] and exp_adv["tobyPicked"], f"Identity picker failed: {exp_adv}"
    assert "❤️" in exp_adv["yumeHeartAfterClick"], f"Yume ❤️ did not survive click re-render: {exp_adv}"
    assert exp_adv["heroTxt"] == exp_adv["donutTxt"], f"Donut total must match Hero total: {exp_adv}"
    assert exp_adv["hasPreBar"] and exp_adv["dayValHasSym"], f"Daily Trend missing Pre-trip bar or currency symbol: {exp_adv}"

    page.locator('#add-expense').click()
    page.wait_for_selector('#sheet[open] .cur-search', timeout=5000)
    page.locator('#sheet .cur-search').first.click()
    time.sleep(0.1)
    cur_check = page.evaluate("""() => {
      const dd = document.querySelector('#sheet .cur-dropdown:not([hidden])');
      const r = dd ? dd.getBoundingClientRect() : null;
      return { open: !!dd, width: r ? r.width : 0, fits: r ? (r.bottom <= window.innerHeight + 2 && r.top >= -2 && r.width >= 220) : false };
    }""")
    assert cur_check["open"] and cur_check["fits"], f"Currency dropdown clipped or failed to open: {cur_check}"

    # Adversarial FX engine assertions: immediate conversion on switch (never stale 1:1), 0-decimal snap, inverse cache, rate formatting, convertTripCurrency
    fx_check = page.evaluate("""() => {
      const tr = window.trip();
      const origCur = tr.currency;
      window.fxSave('JPY', 'HKD', 0.052, '2026-12-14', false);
      window.fxSave('USD', 'HKD', 7.78, '2026-12-14', false);
      const invRate = window.fxLast('HKD', 'JPY')?.rate || 0;
      const jpySnap = window.fxToCents(100, 20.665, 'JPY');
      const vndFmt = window.fxFormatRate(0.0000394, 'VND', 'USD', 'US$');
      const convTrip = {
        currency: 'JPY', budget: 1000000,
        expenses: [{ id: 'ec1', amount: 1000000, paid: { m1: 1000000 }, owed: { m1: 500000, m2: 500000 } }],
        settlements: []
      };
      window.convertTripCurrency(convTrip, 'HKD', 0.052);
      const convOk = convTrip.currency === 'HKD' && convTrip.expenses[0].amount === 52000 && convTrip.expenses[0].owed.m1 === 26000;

      // Test live Add Expense form: enter 10000, switch to HKD (on JPY trip) -> immediate converted output, NEVER stale 1:1
      const amtIn = document.querySelector('#sheet [name=billAmount]');
      const curSel = document.querySelector('#sheet [name=billCur]');
      amtIn.value = '1000';
      amtIn.dispatchEvent(new Event('input', { bubbles: true }));
      curSel.value = origCur === 'HKD' ? 'JPY' : 'HKD';
      curSel.dispatchEvent(new Event('change', { bubbles: true }));
      const immFxCur = document.querySelector('#fx-cur')?.textContent || '';
      const immHidden = document.querySelector('#sheet [name=amount]')?.value || '';
      return { invOk: Math.abs(invRate - (1 / 0.052)) < 0.01, jpySnap, vndFmt, convOk, immFxCur, immHidden };
    }""")
    assert fx_check["invOk"] and fx_check["jpySnap"] == 206700 and "0.0394" in fx_check["vndFmt"] and fx_check["convOk"], f"FX core math failed: {fx_check}"
    assert fx_check["immFxCur"] != "—" and fx_check["immHidden"] != "1000.00", f"FX immediate conversion left stale 1:1 amount: {fx_check}"
    page.locator('#sheet-close').click()

    page.locator('.tabbar a[href$="/map"]').click()
    time.sleep(0.4)
    s4 = read_map()
    assert s4["layerExists"] and s4["spotCount"] == 17, f"Tab roundtrip failed: {s4}"

    # Verify 1-2-3 route toggle second click resets routeSeq selection
    page.locator('#route-toggle').click()
    page.locator('#place-list [data-open-place]').first.click()
    assert page.locator('#route-panel:not([hidden]) .rp-chip').count() == 1, "Expected 1 route chip when 1-2-3 active"
    page.locator('#route-toggle').click()
    route_reset = page.evaluate("""() => ({
      panelHidden: !!document.getElementById('route-panel')?.hidden,
      pressed: document.getElementById('route-toggle')?.getAttribute('aria-pressed')
    })""")
    assert route_reset["panelHidden"] and route_reset["pressed"] == "false", f"1-2-3 toggle off failed to reset selection: {route_reset}"
    page.locator('#route-toggle').click()
    assert page.locator('#route-panel .rp-chip').count() == 0, "Re-opening 1-2-3 must start with empty selection"
    page.locator('#route-toggle').click()

    page.emulate_media(color_scheme="dark")
    page.wait_for_function("""() => {
      const m = window.glMap;
      if (!m || !m.getLayer('trip-spots-icons')) return false;
      if ((m.getSource('trip-spots')?._data?.features?.length || 0) !== 17) return false;
      if (document.querySelector('.map-shell')?.classList.contains('is-loading')) return false;
      const bg = m.getStyle?.()?.layers?.find(l => l.type === 'background')?.paint?.['background-color'];
      return !!(m.getLayer('osm-raster-layer') || (bg && /12/.test(String(bg))));
    }""", timeout=12000)
    page.emulate_media(color_scheme="light")
    page.wait_for_function("() => window.glMap && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17 && !document.querySelector('.map-shell')?.classList.contains('is-loading')", timeout=12000)

    page.locator('.bar.trip-bar a.back').click()
    page.wait_for_selector('[data-lang="zh"]', timeout=5000)
    page.locator('[data-lang="zh"]').click()
    page.wait_for_function("() => document.body.innerText.includes('東京・京都精選示範（4 日遊）')", timeout=5000)
    assert not re.search(r"\\b4 Days\\b", page.locator('main.home').inner_text()), "Home day count not localized"

    page.locator('a.trip-link[href="#/trip/trip-tokyo-kyoto-demo/map"]').click()
    page.wait_for_selector('#place-list', timeout=5000)
    zh_ov = page.evaluate("""() => ({
      addPlace: document.querySelector('#cat-legend [data-add-place]')?.textContent || '',
      day1: document.querySelector('#week-bar [data-pos="1"]')?.textContent || '',
      places: document.getElementById('place-list')?.innerText || ''
    })""")
    assert "新增地點" in zh_ov["addPlace"] and "週五" in zh_ov["day1"] and "明治神宮" in zh_ov["places"], f"Overview ZH failed: {zh_ov}"
    assert "小红书" not in zh_ov["places"], "Simplified 小红书 must not appear in Overview"
    page.locator('#week-bar [data-pos="1"]').click()
    assert "第 1 天" in page.locator('#slider-label').inner_text(), f"Expected 第 1 天 slider label: {page.locator('#slider-label').inner_text()}"
    page.locator('#week-bar [data-pos="0"]').click()

    page.locator('.tabbar a[href$="/days"]').click()
    page.wait_for_selector('.day-num', timeout=5000)
    zh_days = page.locator('main[data-panel="days"]').inner_text()
    assert "第 1 天" in zh_days and "10月16日" in zh_days and "澀谷、明治神宮與原宿" in zh_days and "每日行程" not in zh_days, f"Days ZH failed: {zh_days}"

    page.locator('.tabbar a[href$="/expenses"]').click()
    page.wait_for_selector('.spend', timeout=5000)
    zh_exp = page.locator('main[data-panel="expenses"]').inner_text()
    assert "新宿 Hotel Groove 酒店（2 晚）" in zh_exp and "結算" in zh_exp, f"Expenses ZH failed: {zh_exp}"
    assert "小红书" not in page.locator('body').inner_text(), "Simplified 小红书 must not appear in UI"
    page.locator('#settle').click()
    page.wait_for_selector('#sheet[open] .sum-table', timeout=5000)
    settle_rect = page.evaluate("""() => {
      const wrap = document.querySelector('#sheet .exp-table-wrap');
      const tbl = document.querySelector('#sheet .sum-table');
      return {
        wrapH: wrap?.getBoundingClientRect().height || 0,
        tableH: tbl?.getBoundingClientRect().height || 0,
        tableNoClip: Boolean(wrap && tbl && tbl.scrollWidth <= wrap.clientWidth + 2),
        waBtnH: document.getElementById('settle-wa-all')?.getBoundingClientRect().height || 999
      };
    }""")
    assert settle_rect["wrapH"] > 80 and settle_rect["tableH"] > 80 and settle_rect["tableNoClip"], f"Settle .sum-table collapsed or clipped: {settle_rect}"
    assert settle_rect["waBtnH"] <= 56, f"Settle WhatsApp summary button wrapped onto 2 lines: {settle_rect}"
    page.locator('#sheet-close').click()

    page.locator('.bar.trip-bar a.back').click()
    page.wait_for_selector('[data-lang="en"]', timeout=5000)
    page.locator('[data-lang="en"]').click()
    page.wait_for_function("() => document.body.innerText.includes('Tokyo & Kyoto Showcase (4 Days)')", timeout=5000)

    # Fresh zh-HK locale auto-detection
    ctx_hk = browser.new_context(viewport={"width": 390, "height": 844}, locale="zh-HK", service_workers="block")
    page_hk = ctx_hk.new_page()
    page_hk.goto(base_url, wait_until="domcontentloaded")
    page_hk.wait_for_selector(".trip-row", timeout=8000)
    hk_auto = page_hk.evaluate("() => ({ lang: document.documentElement.lang, text: document.body.innerText })")
    assert hk_auto["lang"] == "zh-HK", f"Expected html[lang=zh-HK], got {hk_auto['lang']}"
    assert "我的旅程" in hk_auto["text"] and "東京・京都精選示範（4 日遊）" in hk_auto["text"], f"zh-HK auto-detect failed: {hk_auto['text'][:200]}"
    ctx_hk.close()

    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    page2 = ctx2.new_page()
    page2.route("**://tiles.openfreemap.org/**", lambda r: r.abort())
    page2.goto(base_url + "#/trip/trip-tokyo-kyoto-demo/map", wait_until="domcontentloaded")
    page2.wait_for_function("() => window.glMap && window.glMap.getLayer('osm-raster-layer') && window.glMap.getLayer('trip-spots-icons') && (window.glMap.getSource('trip-spots')?._data?.features?.length || 0) === 17", timeout=12000)
    ctx2.close()

    assert len(errors) == 0, f"Unexpected browser errors: {errors}"
    browser.close()
`;
  execFileSync('python3', ['-c', pyScript], {
    stdio: 'inherit',
    env: { ...process.env, VERIFY_BASE_URL: baseUrl, VERIFY_CHROME_PATH: chromePath }
  });
  console.log('PASS: Python Playwright E2E (Firebase config, streamlined menus, Dark Mode map, EN↔ZH round-trip, HK auto-detect, zero sheet leaks, OSM fallback, 0 errors)');
}

async function runBrowserE2E() {
  step('4. Real Headless Browser E2E Regression Gate (Playwright + vite preview)');
  const hasNodePw = await canRunNodePlaywright();
  const hasPyPw = !hasNodePw && canRunPythonPlaywright();
  const chromePath = detectChromeExecutable();

  if (!hasNodePw && !hasPyPw) {
    if (process.env.CI === 'true') {
      throw new Error('Playwright is required in CI but neither Node nor Python playwright was found.');
    }
    console.log('SKIP: Playwright not installed locally; unit + dist + PII checks passed.');
    return;
  }

  const port = 4178;
  const baseUrl = `http://127.0.0.1:${port}/trip_planner/`;
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const srv = spawn(process.execPath, [viteBin, 'preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore'
  });
  srv.unref();

  try {
    await waitForServer(baseUrl, 15000);
    if (hasNodePw) {
      await runNodePlaywrightE2E(baseUrl, chromePath);
    } else {
      runPythonPlaywrightE2E(baseUrl, chromePath);
    }
  } finally {
    try { process.kill(-srv.pid, 'SIGTERM'); } catch {}
    await new Promise((r) => setTimeout(r, 200));
    try { process.kill(-srv.pid, 'SIGKILL'); } catch {}
    try { srv.kill('SIGKILL'); } catch {}
  }
}

async function main() {
  runPiiAudit();
  await runUnitTests();
  runDistIntegrity();
  await runBrowserE2E();
  console.log('\nALL VERIFICATION GATES PASSED (100% GREEN).');
  process.exit(0);
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
