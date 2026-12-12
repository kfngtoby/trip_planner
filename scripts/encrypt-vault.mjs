#!/usr/bin/env node
/**
 * Builds the 13-day Setouchi Christmas trip from a local (uncommitted) Markdown itinerary
 * and encrypts it using PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM
 * into src/vault/christmas-vault.json.
 *
 * Usage:
 *   TRIP_VAULT_PASSCODE="..." node scripts/encrypt-vault.mjs /path/to/setouchi-christmas-trip-refined.md
 *
 * Passphrase MUST be provided via TRIP_VAULT_PASSCODE env var and is never stored or logged.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encryptTripPayload, DEFAULT_ITERATIONS } from '../src/vault/trip-vault.js';
import { reconcileTripPins } from '../src/location/pin-sync.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const passphrase = process.env.TRIP_VAULT_PASSCODE || '';
if (passphrase.length < 6) {
  console.error('ERROR: TRIP_VAULT_PASSCODE environment variable (min 6 chars) is required.');
  process.exit(1);
}

const rawMdPath = process.argv[2] || process.env.TRIP_MD_PATH || '';
if (!rawMdPath) {
  console.error('ERROR: Provide the local Markdown file path as an argument or via TRIP_MD_PATH.');
  process.exit(1);
}
const mdPath = path.resolve(process.cwd(), rawMdPath);
if (!fs.existsSync(mdPath)) {
  console.error(`ERROR: Markdown file not found: ${mdPath}`);
  process.exit(1);
}
const md = fs.readFileSync(mdPath, 'utf8');

const DAY_META = [
  { id: 'd1', date: '2026-12-22', place: 'Hong Kong → KIX → Himeji', spotId: 'himeji_hotel' },
  { id: 'd2', date: '2026-12-23', place: 'Kobe · Sannomiya & Harbour', spotId: 'kobe_sannomiya' },
  { id: 'd3', date: '2026-12-24', place: 'Tottori Sand Dunes', spotId: 'tottori_dunes' },
  { id: 'd4', date: '2026-12-25', place: 'Okayama & Himeji', spotId: 'okayama_korakuen' },
  { id: 'd5', date: '2026-12-26', place: 'Takamatsu · Slowpoke Day', spotId: 'slowpoke_park' },
  { id: 'd6', date: '2026-12-27', place: 'Takamatsu → Haneda → Tokyo', spotId: 'ritsurin_garden' },
  { id: 'd7', date: '2026-12-28', place: 'Tokyo · Akihabara & Nakano', spotId: 'akihabara_hareruya2' },
  { id: 'd8', date: '2026-12-29', place: 'Tokyo · Harajuku & Shibuya', spotId: 'shibuya_parco' },
  { id: 'd9', date: '2026-12-30', place: 'Tokyo · Machida & Shimokitazawa', spotId: 'machida_bookoff' },
  { id: 'd10', date: '2026-12-31', place: 'Tokyo · Sumida & Asakusa', spotId: 'skytree_solamachi' },
  { id: 'd11', date: '2027-01-01', place: 'Tokyo · Hatsumode', spotId: 'sensoji_asakusa' },
  { id: 'd12', date: '2027-01-02', place: 'Tokyo · Ikebukuro', spotId: 'ikebukuro_sunshine' },
  { id: 'd13', date: '2027-01-03', place: 'Tokyo → Shin-Osaka → HK', spotId: 'tokyo_station' }
];

function stripMd(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function parseDaysFromMarkdown(markdown) {
  const sections = markdown.split(/^### Day (\d+)\s+—\s+/m);
  const days = [];
  for (let i = 1; i < sections.length; i += 2) {
    const dayNum = Number(sections[i]);
    const body = sections[i + 1] || '';
    const meta = DAY_META[dayNum - 1];
    if (!meta) continue;

    const lines = body.split('\n');
    const heading = (lines.shift() || '').trim();
    const titlePart = heading.includes('·') ? heading.split('·').slice(1).join('·').trim() : heading;

    const bullets = [];
    for (const line of lines) {
      if (line.startsWith('---') || line.startsWith('## ')) break;
      const m = line.match(/^- (.+)$/);
      if (m) bullets.push(stripMd(m[1]));
    }

    const items = bullets.map((text, idx) => {
      const timeMatch = text.match(/\b(\d{1,2}:\d{2})\b/);
      const time = timeMatch ? timeMatch[1].padStart(5, '0') : '';
      const colonIdx = text.indexOf(':');
      const title =
        colonIdx > 0 && colonIdx <= 48
          ? text.slice(0, colonIdx).trim()
          : text.slice(0, 64).trim() + (text.length > 64 ? '…' : '');
      return {
        id: `i${dayNum}-${idx + 1}`,
        time,
        title,
        note: text,
        ...(idx === 0 && meta.spotId ? { spotId: meta.spotId } : {})
      };
    });

    days.push({
      id: meta.id,
      date: meta.date,
      title: titlePart || `Day ${dayNum}`,
      place: meta.place,
      items
    });
  }
  return days;
}

const SPOTS = [
  {
    id: 'himeji_hotel',
    name: 'Comfort Hotel Himeji / Himeji Station',
    jp: 'コンフォートホテル姫路',
    city: 'Himeji',
    cat: 'base',
    lat: 34.8273,
    lon: 134.6908,
    hours: 'Check-in 15:00 · Breakfast included',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Comfort+Hotel+Himeji',
    note: 'Himeji base for Days 1–4. Himeji Castle 9:00–17:00 (¥2,500).',
    days: ['d1', 'd4']
  },
  {
    id: 'kobe_sannomiya',
    name: 'Kobe Sannomiya (Yazawa / Hareruya2 / OPA)',
    jp: '三宮・ハーバーランド',
    city: 'Kobe',
    cat: 'food',
    lat: 34.6937,
    lon: 135.1955,
    hours: 'Yazawa lunch 11:00–16:00 · Hareruya2 12:00+',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Sannomiya+Station+Kobe',
    note: 'Yazawa Kobe beef lean set ¥4,840pp (book online by 22 Dec). Hareruya2 Sannomiya opens 12:00.',
    days: ['d2']
  },
  {
    id: 'tottori_dunes',
    name: 'Tottori Sand Dunes & Sand Museum',
    jp: '鳥取砂丘・砂の美術館',
    city: 'Tottori',
    cat: 'sights',
    lat: 35.5407,
    lon: 134.2294,
    hours: '09:00–17:00 (winter)',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Tottori+Sand+Dunes',
    note: 'High weather risk — fallback to Sand Museum + Visitor Center in rain/wind. Card Kingdom Ekimae opens 14:00.',
    days: ['d3']
  },
  {
    id: 'okayama_korakuen',
    name: 'Okayama Korakuen & Hareruya2 PESCA',
    jp: '岡山後楽園・晴れる屋2 岡山',
    city: 'Okayama',
    cat: 'sights',
    lat: 34.6673,
    lon: 133.9357,
    hours: 'Korakuen 08:00–17:00 · Hareruya2 11:00–20:00',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Okayama+Korakuen',
    note: 'Korakuen Garden morning, Hareruya2 Okayama (PESCA) for old-back singles, Aeon Mall Okayama.',
    days: ['d4']
  },
  {
    id: 'slowpoke_park',
    name: 'Slowpoke Park Ayagawa & Takamatsu',
    jp: 'ヤドン公園（ひだまり公園あやがわ）',
    city: 'Takamatsu',
    cat: 'sights',
    lat: 34.2484,
    lon: 133.9183,
    hours: 'Park open · Pokémon Center Kagawa 10:00–20:00',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Yadon+Park+Ayagawa+Kagawa',
    note: 'Kagawa × Slowpoke stamp rally, Slowpoke Postbox (Sat counter before 17:00), Udon Baka Ichidai.',
    days: ['d5']
  },
  {
    id: 'ritsurin_garden',
    name: 'Ritsurin Garden',
    jp: '栗林公園',
    city: 'Takamatsu',
    cat: 'sights',
    lat: 34.3299,
    lon: 134.0442,
    hours: '07:00–17:00 (Dec) · ¥500',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Ritsurin+Garden+Takamatsu',
    note: 'Early morning garden walk before evening flight Takamatsu → Haneda T1.',
    days: ['d6']
  },
  {
    id: 'akihabara_hareruya2',
    name: 'Hareruya2 Akihabara & Nakano Broadway',
    jp: '晴れる屋2 秋葉原・中野ブロードウェイ',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.6997,
    lon: 139.7714,
    hours: 'Hareruya2 10:00+ · Mandarake 12:00–20:00',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Hareruya2+Akihabara+Tokyo',
    note: 'Main vintage Slowpoke/Slowbro/Slowking card hunt: Hareruya2 Tower, Mandarake Complex, Nakano Card-kan.',
    days: ['d7']
  },
  {
    id: 'shibuya_parco',
    name: 'Harajuku @cosme & Shibuya PARCO / 109',
    jp: '原宿・渋谷PARCO・SHIBUYA109',
    city: 'Tokyo',
    cat: 'fashion',
    lat: 35.6620,
    lon: 139.6987,
    hours: '@cosme 11:00–21:00 · 109 10:00–21:00',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Shibuya+PARCO+Tokyo',
    note: 'Fashion/cosmetics/colour-con trial box + Pokémon Center Shibuya (closed 1–2 Jan).',
    days: ['d8']
  },
  {
    id: 'machida_bookoff',
    name: 'Book Off Super Bazaar Machida & Shimokitazawa',
    jp: 'BOOKOFF SUPER BAZAAR 町田中央通り店',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.5435,
    lon: 139.4465,
    hours: '10:00–21:30 (verify 30 Dec)',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Book+Off+Super+Bazaar+Machida',
    note: 'Secondhand card lottery + Shimokitazawa vintage. Reserve Mugitoro toshikoshi soba by 15:00.',
    days: ['d9']
  },
  {
    id: 'skytree_solamachi',
    name: 'Tokyo Skytree Town / Solamachi',
    jp: '東京ソラマチ・ポケモンセンタースカイツリータウン',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.7101,
    lon: 139.8107,
    hours: '31 Dec retail 10:00–19:00',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Tokyo+Skytree+Town+Solamachi',
    note: 'Pokémon Center Skytree Town, Ichiran Asakusa (31 Dec 09:00–24:00), Skytree.',
    days: ['d10']
  },
  {
    id: 'sensoji_asakusa',
    name: 'Senso-ji Temple (Hatsumode)',
    jp: '浅草寺',
    city: 'Tokyo',
    cat: 'sights',
    lat: 35.7148,
    lon: 139.7967,
    hours: 'Go before 08:00–09:00 on 1 Jan',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Senso-ji+Temple+Asakusa',
    note: 'New Year hatsumode; optional Mandarake Complex daidashi 12:00–20:00.',
    days: ['d11']
  },
  {
    id: 'ikebukuro_sunshine',
    name: 'Ikebukuro Sunshine City & PARCO',
    jp: '池袋サンシャインシティ・池袋PARCO',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.7290,
    lon: 139.7186,
    hours: '10:00–20:00 (2 Jan sale)',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Sunshine+City+Ikebukuro',
    note: 'Hareruya2 Ikebukuro, Pokémon Center Mega Tokyo, PARCO/alpa sales & colour-con restock.',
    days: ['d12']
  },
  {
    id: 'tokyo_station',
    name: 'Tokyo Station → Shin-Osaka → KIX',
    jp: '東京駅・新大阪駅・関西国際空港',
    city: 'Tokyo',
    cat: 'train',
    lat: 35.6812,
    lon: 139.7671,
    hours: 'Shinkansen 14:09–16:36',
    link: '',
    gmaps: 'https://www.google.com/maps/search/?api=1&query=Tokyo+Station',
    note: 'Character Street & Ramen Street; tax-free Customs kiosk before bag drop at KIX (+30–45 min).',
    days: ['d13']
  }
];

const days = parseDaysFromMarkdown(md);
if (days.length !== 13) {
  throw new Error(`Expected 13 days from ${mdPath}, got ${days.length}`);
}

const trip = {
  id: 'christmas-13d',
  name: 'Setouchi Christmas Trip (13 Days)',
  currency: 'JPY',
  members: [
    { id: 'm-1', name: 'Traveler 1' },
    { id: 'm-2', name: 'Traveler 2' }
  ],
  days,
  spots: SPOTS,
  expenses: [],
  settlements: [],
  locked: true
};

reconcileTripPins(trip);

const envelope = await encryptTripPayload(trip, passphrase, {
  id: 'christmas-13d',
  iterations: DEFAULT_ITERATIONS
});
const outPath = path.join(ROOT, 'src/vault/christmas-vault.json');
const outJson = JSON.stringify(envelope, null, 2) + '\n';
fs.writeFileSync(outPath, outJson, 'utf8');

console.log(JSON.stringify({
  ok: true,
  source: mdPath,
  output: 'src/vault/christmas-vault.json',
  id: envelope.id,
  kdf: envelope.kdf,
  iterations: envelope.iterations,
  cipher: envelope.cipher,
  days: trip.days.length,
  spots: trip.spots.length,
  bytes: Buffer.byteLength(outJson, 'utf8')
}));
