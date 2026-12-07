#!/usr/bin/env node
/**
 * Encrypts the original 13-day Christmas trip (commit db0c25f:seed.js + db0c25f:trip-ux-fixes.js Jan 1 update)
 * using PBKDF2-SHA256 (600,000 iterations) + AES-256-GCM into src/vault/christmas-vault.json.
 *
 * Passphrase MUST be provided via TRIP_VAULT_PASSCODE env var and is never stored or logged.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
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

// 1. Load original 13-day trip from git commit db0c25f:seed.js
const seedSrc = execFileSync('git', ['show', 'db0c25f:seed.js'], { cwd: ROOT, encoding: 'utf8' });
const seedCtx = {};
vm.runInNewContext(`${seedSrc}\nthis.__seedTrip = SEED_TRIP;`, seedCtx);
const trip = seedCtx.__seedTrip;
if (!trip || !Array.isArray(trip.days) || trip.days.length !== 13) {
  throw new Error('Failed to extract 13-day trip from db0c25f:seed.js');
}

// 2. Apply the Jan 1 patch directly from db0c25f:trip-ux-fixes.js in an isolated VM
const uxSrc = execFileSync('git', ['show', 'db0c25f:trip-ux-fixes.js'], { cwd: ROOT, encoding: 'utf8' });
const fnStart = uxSrc.indexOf('function patchJan1Kisarazu()');
const fnEnd = uxSrc.indexOf("window.addEventListener('DOMContentLoaded'", fnStart);
if (fnStart < 0 || fnEnd < 0) {
  throw new Error('Could not locate patchJan1Kisarazu in db0c25f:trip-ux-fixes.js');
}
const patchFnCode = uxSrc.slice(fnStart, fnEnd);
const patchCtx = {
  db: { version: 3, trips: [trip] },
  localStorage: { getItem: () => null, setItem: () => {} },
  saveDb: () => {},
  route: () => {},
  setTimeout: () => {}
};
vm.runInNewContext(`${patchFnCode}\npatchJan1Kisarazu();`, patchCtx);

// 3. Ensure bidirectional pin consistency and default Edit-Lock
trip.settlements = Array.isArray(trip.settlements) ? trip.settlements : [];
trip.expenses = Array.isArray(trip.expenses) ? trip.expenses : [];
trip.locked = true;
reconcileTripPins(trip);

// 4. Encrypt strictly to ciphertext envelope
const envelope = await encryptTripPayload(trip, passphrase, {
  id: 'christmas-13d',
  iterations: DEFAULT_ITERATIONS
});
const outPath = path.join(ROOT, 'src/vault/christmas-vault.json');
const outJson = JSON.stringify(envelope, null, 2) + '\n';
fs.writeFileSync(outPath, outJson, 'utf8');

console.log(JSON.stringify({
  ok: true,
  output: 'src/vault/christmas-vault.json',
  id: envelope.id,
  kdf: envelope.kdf,
  iterations: envelope.iterations,
  cipher: envelope.cipher,
  days: trip.days.length,
  spots: trip.spots.length,
  bytes: Buffer.byteLength(outJson, 'utf8')
}));
