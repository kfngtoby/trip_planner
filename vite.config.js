import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const LEGACY_FILES = [
  ['firebase-config.js', []],
  ['locale.js', ['t', 'setLanguage']],
  ['seed.js', ['SEED_TRIP']],
  ['seed-research.js', ['applySeedPatches']],
  ['store.js', ['db', 'loadDb', 'saveDb', 'flushDb', 'migrateLegacySeedDb', 'guardTripUnlocked', 'getTrip', 'openSheet', 'closeSheet', 'toast', 'esc', 'safeUrl', 'safeJsonParse', 'sanitizeTrip', 'uid', 'spotColor', 'dayColor', 'money', 'toCents', 'fmtDate', 'todayIso', 'addDays', 'hasCoords', 'daySpots', 'tripTotal', 'gmapsPlaceUrl', 'gmapsDirectionsUrl', 'geocode']],
  ['fashion-catalog.js', []],
  ['places.js', ['renderMapTab', 'fitMap', 'showSpotCard', 'hideSpotCard', 'renderRoutePanel', 'destroyMap', 'placeForm', 'placeSheet', 'overviewDay', 'refreshPlaces', 'updatePins', 'filteredSpots', 'renderLegend', 'focusSpot', 'openSpot']],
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
  ['app.js', ['route', 'go', 'trip', 'renderHome', 'renderTrip', 'renderDaysTab', 'tripForm', 'tripMenu', 'importTrip', 'itemForm', 'removeItem', 'deleteDay', 'dayForm']],
  ['map-enhancements.js', []],
  ['backup-coords.js', []],
  ['slowpoke.js', []],
  ['nearby-fixes.js', []],
  ['visited.js', []],
  ['trip-ux-fixes.js', []],
  ['ux-feedback-fixes.js', []],
  ['pwa-onboarding.js', []]
];

// Top-level legacy functions overridden via `window.<fn> = ...` by downstream enhancement scripts.
// Rewriting their declarations to `window.<fn> = function __orig_<fn>` keeps bare calls inside
// the bundled ES module dynamically routed through `window.<fn>`, matching classic <script> scope.
const PATCHABLE_GLOBALS = new Set([
  'applySeedPatches',
  'spotColor',
  'saveDb',
  'filteredSpots',
  'renderLegend',
  'renderMapTab',
  'refreshPlaces',
  'updatePins',
  'fitMap',
  'focusSpot',
  'openSpot',
  'showSpotCard',
  'hideSpotCard',
  'destroyMap',
  'renderRoutePanel',
  'allCatalog',
  'discover',
  'rcClean',
  'rcPrepare',
  'rcCurrency',
  'rcParseLines',
  'renderExpensesTab',
  'expenseForm',
  'xlsxBuild',
  'xlsxReadGrid',
  'route',
  'renderHome',
  'renderTrip',
  'renderDaysTab',
  'tripForm',
  'tripMenu',
  'importTrip'
]);

const PATCHABLE_DECL_RE = new RegExp(
  `^(async\\s+)?function\\s+(${[...PATCHABLE_GLOBALS].join('|')})\\s*\\(`,
  'gm'
);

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
        src = src.replace(PATCHABLE_DECL_RE, (_, asyncKw, fnName) => (
          `window.${fnName} = ${asyncKw || ''}function __orig_${fnName}(`
        ));
        chunks.push(`\n/* === ${file} === */\n${src}\n`);
        const exportGlobals = globals.filter((g) => !PATCHABLE_GLOBALS.has(g));
        if (exportGlobals.length) {
          const exportsLine = exportGlobals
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
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/unpkg\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-libs-v2',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          },
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/(styles\/|planet)/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'tiles-style-v2',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 7 }
            }
          },
          {
            urlPattern: /^https:\/\/(tiles\.openfreemap\.org|tile\.openstreetmap\.org)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tiles-gl-v2',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ]
});
