import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const LEGACY_FILES = [
  ['firebase-config.js', []],
  ['locale.js', ['t', 'setLanguage']],
  ['seed.js', ['SEED_TRIP']],
  ['seed-research.js', ['applySeedPatches']],
  ['store.js', ['db', 'loadDb', 'saveDb', 'flushDb', 'getTrip', 'openSheet', 'closeSheet', 'toast', 'esc', 'safeUrl', 'safeJsonParse', 'sanitizeTrip', 'uid', 'spotColor', 'dayColor', 'money', 'toCents', 'fmtDate', 'todayIso', 'addDays', 'hasCoords', 'daySpots', 'tripTotal', 'gmapsPlaceUrl', 'gmapsDirectionsUrl', 'geocode']],
  ['fashion-catalog.js', []],
  ['places.js', ['renderMapTab', 'fitMap', 'showSpotCard', 'hideSpotCard', 'renderRoutePanel', 'destroyMap', 'placeForm', 'placeSheet', 'overviewDay', 'refreshPlaces', 'updatePins']],
  ['reco.js', ['allCatalog']],
  ['japan-chains.js', []],
  ['fx.js', []],
  ['receipt.js', ['rcClean', 'rcPrepare', 'rcCurrency', 'rcParseLines', 'rcPreparePdf', 'rcLanguage', 'rcContinue', 'receiptScanHtml', 'initReceiptScan']],
  ['receipt-ocr-fixes.js', []],
  ['locate.js', []],
  ['splitter.js', ['renderExpensesTab', 'expenseForm', 'balances', 'simplifyDebts']],
  ['sync.js', ['syncHook', 'syncDeleteTrip', 'shareTripSheet', 'renderAccount']],
  ['ai.js', []],
  ['discovery.js', ['discover']],
  ['csv.js', []],
  ['xlsx.js', ['xlsxBuild', 'xlsxReadGrid']],
  ['xlsx-v2.js', []],
  ['map-enhancements.js', []],
  ['backup-coords.js', []],
  ['app.js', ['route', 'go', 'trip', 'renderHome', 'renderTrip', 'renderDaysTab', 'tripForm', 'tripMenu', 'importTrip', 'itemForm', 'removeItem', 'deleteDay', 'dayForm']],
  ['slowpoke.js', []],
  ['nearby-fixes.js', []],
  ['visited.js', []],
  ['trip-ux-fixes.js', []],
  ['ux-feedback-fixes.js', []],
  ['pwa-onboarding.js', []]
];

function legacyAppPlugin() {
  const virtualId = '@legacy-app';
  const resolvedId = '\0' + virtualId;
  return {
    name: 'legacy-app-bundle',
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    load(id) {
      if (id !== resolvedId) return null;
      const root = process.cwd();
      const chunks = ["'use strict';\n"];
      for (const [file, globals] of LEGACY_FILES) {
        const fullPath = path.join(root, file);
        this.addWatchFile(fullPath);
        let src = fs.readFileSync(fullPath, 'utf8');
        src = src.replace(/^\s*['"]use strict['"];?\s*/gm, '');
        chunks.push(`\n/* === ${file} === */\n${src}\n`);
        if (globals.length) {
          const exportsLine = globals
            .map((g) => g === 'db'
              ? `if (typeof Object.defineProperty === 'function' && !Object.getOwnPropertyDescriptor(window, 'db')) { Object.defineProperty(window, 'db', { get: () => db, set: (v) => { db = v; }, configurable: true }); }`
              : `if (typeof ${g} !== 'undefined') window.${g} = ${g};`)
            .join(' ');
          chunks.push(`${exportsLine}\n`);
        }
      }
      return chunks.join('\n');
    },
    generateBundle() {
      const root = process.cwd();
      for (const asset of ['manifest.webmanifest', 'exceljs.min.js', 'slowpoke.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
        const p = path.join(root, asset);
        if (fs.existsSync(p)) {
          this.emitFile({ type: 'asset', fileName: asset, source: fs.readFileSync(p) });
        }
      }
    }
  };
}

export default defineConfig({
  base: '/trip_planner/',
  build: {
    chunkSizeWarningLimit: 700
  },
  plugins: [
    legacyAppPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/unpkg\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-libs-v1',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          },
          {
            urlPattern: /^https:\/\/(tiles\.openfreemap\.org|tile\.openstreetmap\.org)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tiles-gl-v1',
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ]
});
