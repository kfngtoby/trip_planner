import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const LEGACY_FILES = [
  ['firebase-config.js', []],
  ['locale.js', ['language', 't', 'setLanguage']],
  ['seed.js', ['SEED_TRIP']],
  ['seed-research.js', ['applySeedPatches']],
  ['store.js', ['db', '$', '$$', 'CATS', 'OVERVIEW_BUCKETS', 'catBucketOf', 'catBucketColor', 'catIcon', 'getUsedSpotIds', 'DAY_COLORS', 'EXPENSE_CATS', 'FASHION_SUBS', 'FASHION_STARTERS', 'L', 'setL', 'loadDb', 'saveDb', 'flushDb', 'migrateLegacySeedDb', 'guardTripUnlocked', 'getTrip', 'openSheet', 'closeSheet', 'sheetError', 'toast', 'esc', 'safeUrl', 'safeJsonParse', 'sanitizeTrip', 'uid', 'spotColor', 'dayColor', 'money', 'fmtMoney', 'fmtOrigAmount', 'curSymbol', 'curDecimals', 'convertTripCurrency', 'normExpenseCat', 'isApprovedExpense', 'isApprovedSettlement', 'balances', 'toCents', 'fmtDate', 'todayIso', 'todayDay', 'addDays', 'hasCoords', 'daySpots', 'tripTotal', 'gmapsPlaceUrl', 'gmapsDirectionsUrl', 'parseGmapsLink', 'geocode', 'catFromText', 'guessStopCat', 'stopCat', 'subLabel', 'memberName', 'download', 'saveFile', 'slug']],
  ['fx.js', ['fxInfo', 'fxDecimals', 'fxUnitScale', 'fxFormatRate', 'fxToCents', 'fxSave', 'fxLast', 'fxLive', 'fxOptions']],
  ['ai.js', ['aiAvailable', 'aiExtractPlaces']],
  ['places.js', ['mapDay', 'activeSubs', 'cityOf', 'guessCat', 'parseXhs', 'weekDays', 'renderFashionGuide', 'renderMapTab', 'fitMap', 'showSpotCard', 'hideSpotCard', 'renderRoutePanel', 'destroyMap', 'placeForm', 'placeSheet', 'simpleAdd', 'overviewDay', 'refreshPlaces', 'updatePins', 'filteredSpots', 'renderLegend', 'focusSpot', 'openSpot']],
  ['sync.js', ['SYNC', 'syncEnabled', 'syncHook', 'syncDeleteTrip', 'shareTripSheet', 'renderAccount', 'formatShareCode', 'extractShareCode', 'isTripOwner', 'needsExpenseApproval', 'currentViewerMember', 'setViewerMember', 'recordTripActivity', 'openActivitySheet', 'unreadActivityCount', 'mergeSharedTrip', 'syncReceiptProof', 'fetchReceiptProof', 'composeExternalMessage']],
  ['app.js', ['route', 'go', 'trip', 'kmBetween', 'openSet', 'snapshot', 'undoToast', 'renderHome', 'renderTrip', 'renderDaysTab', 'tripForm', 'tripMenu', 'importTrip', 'itemForm', 'removeItem', 'deleteDay', 'dayForm']],
  ['map-enhancements.js', ['tabDirty']],
  ['visited.js', []],
  ['trip-ux-fixes.js', []],
  ['ux-feedback-fixes.js', []],
  ['pwa-onboarding.js', []]
];

const MUTABLE_GLOBALS = new Set(['db', 'language', 'mapDay']);

const LAZY_SPLIT_CHUNKS = {
  '@legacy-expenses': {
    files: ['splitter.js'],
    imports: ['$', 'DAY_COLORS', 'EXPENSE_CATS', 'L', 'setL', 'SYNC', 'addDays', 'balances', 'closeSheet', 'composeExternalMessage', 'convertTripCurrency', 'curDecimals', 'curSymbol', 'currentViewerMember', 'download', 'esc', 'fmtDate', 'fmtMoney', 'fmtOrigAmount', 'formatShareCode', 'fxDecimals', 'fxFormatRate', 'fxInfo', 'fxLast', 'fxLive', 'fxOptions', 'fxSave', 'fxToCents', 'fxUnitScale', 'guardTripUnlocked', 'isApprovedExpense', 'isApprovedSettlement', 'isTripOwner', 'memberName', 'money', 'needsExpenseApproval', 'normExpenseCat', 'openSheet', 'recordTripActivity', 'saveDb', 'setViewerMember', 'shareTripSheet', 'sheetError', 'slug', 'syncEnabled', 't', 'toCents', 'toast', 'todayIso', 'trip', 'tripTotal', 'uid'],
    exports: ['expHeadOf', 'expImportRows', 'expImportSheet', 'renderExpensesTab', 'expenseForm', 'membersSheet', 'settleSheet', 'simplifyDebts', 'memberSummary']
  },
  '@legacy-io': {
    files: ['csv.js', 'xlsx.js'],
    imports: ['$', '$$', 'CATS', 'EXPENSE_CATS', 'addDays', 'catFromText', 'closeSheet', 'download', 'esc', 'expHeadOf', 'expImportRows', 'gmapsPlaceUrl', 'guardTripUnlocked', 'guessStopCat', 'hasCoords', 'language', 'memberName', 'openSet', 'openSheet', 'parseGmapsLink', 'renderDaysTab', 'route', 'saveDb', 'saveFile', 'slug', 'snapshot', 'stopCat', 't', 'toast', 'todayIso', 'trip', 'uid', 'undoToast'],
    exports: ['CSV_TIME_TAGS', 'CSV_NOTE_TAGS', 'csvParse', 'csvPickFile', 'csvReadFile', 'csvImportRows', 'csvImportSheet', 'csvExport', 'csvRecords', 'csvSampleRecords', 'xlsxBuild', 'xlsxReadGrid', 'xlsxExport', 'xlsxTemplateDownload', 'xlsxReadFile', 'expXlsxExport', 'expXlsxTemplateDownload', 'expXlsxReadFile', 'tripXlsxImportSheet']
  },
  '@legacy-ocr': {
    files: ['receipt.js', 'locate.js'],
    imports: ['$', '$$', 'L', 'cityOf', 'download', 'esc', 'expenseForm', 'fxDecimals', 'geocode', 'go', 'guessCat', 'hasCoords', 'money', 'safeUrl', 't', 'toast', 'trip'],
    exports: ['rcClean', 'rcPrepare', 'rcPreparePdf', 'rcCurrency', 'rcLanguage', 'rcParseLines', 'rcParse', 'rcContinue', 'initReceiptScan', 'lcLoadT', 'lcShrink', 'locatePlace', 'wireLocate']
  },
  '@legacy-fashion': {
    files: ['fashion-catalog.js', 'reco.js'],
    imports: ['$', '$$', 'FASHION_SUBS', 'L', 'activeSubs', 'aiAvailable', 'aiExtractPlaces', 'closeSheet', 'esc', 'fmtDate', 'geocode', 'gmapsDirectionsUrl', 'go', 'guardTripUnlocked', 'hasCoords', 'kmBetween', 'openSheet', 'parseXhs', 'refreshPlaces', 'renderFashionGuide', 'saveDb', 'subLabel', 't', 'toast', 'todayDay', 'trip', 'uid', 'weekDays'],
    exports: ['RECO_CITIES', 'FASHION_CATALOG', 'reco', 'allCatalog', 'recoHtml', 'drawRecoMarkers', 'wireReco', 'importSheet']
  }
};

// Top-level legacy functions overridden via `window.<fn> = ...` by downstream enhancement scripts.
// Rewriting their declarations to `window.<fn> = function __orig_<fn>` keeps bare calls inside
// the bundled ES module dynamically routed through `window.<fn>`, matching classic <script> scope.
const PATCHABLE_GLOBALS = new Set([
  'applySeedPatches',
  'openSheet',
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
  'renderExpensesTab',
  'expenseForm',
  'route',
  'renderHome',
  'renderTrip',
  'renderDaysTab',
  'tripForm',
  'tripMenu',
  'importTrip',
  'undoToast'
]);

const PATCHABLE_DECL_RE = new RegExp(
  `^(async\\s+)?function\\s+(${[...PATCHABLE_GLOBALS].join('|')})\\s*\\(`,
  'gm'
);

function legacyAppPlugin() {
  const virtualId = '@legacy-app';
  const resolvedIds = new Map([
    [virtualId, '\0' + virtualId],
    ...Object.keys(LAZY_SPLIT_CHUNKS).map((k) => [k, '\0' + k])
  ]);
  const reverseIds = new Map([...resolvedIds.entries()].map(([k, v]) => [v, k]));

  return {
    name: 'legacy-app-bundle',
    resolveId(id) {
      if (resolvedIds.has(id)) return resolvedIds.get(id);
    },
    load(id) {
      const name = reverseIds.get(id);
      if (!name) return null;
      const root = process.cwd();

      if (name === virtualId) {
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
              .map((g) => MUTABLE_GLOBALS.has(g)
                ? `if (typeof Object.defineProperty === 'function' && !Object.getOwnPropertyDescriptor(window, '${g}')) { Object.defineProperty(window, '${g}', { get: () => ${g}, set: (v) => { ${g} = v; }, configurable: true }); }`
                : `if (typeof ${g} !== 'undefined') window.${g} = ${g};`)
              .join(' ');
            chunks.push(`${exportsLine}\n`);
          }
        }
        return chunks.join('\n');
      }

      const spec = LAZY_SPLIT_CHUNKS[name];
      if (!spec) return null;
      const chunks = [`const { ${spec.imports.join(', ')} } = window;\n`];
      for (const file of spec.files) {
        const fullPath = path.join(root, file);
        this.addWatchFile(fullPath);
        let src = fs.readFileSync(fullPath, 'utf8');
        src = src.replace(/^\s*['"]use strict['"];?\s*/gm, '');
        chunks.push(`\n/* === ${file} === */\n${src}\n`);
      }
      chunks.push(
        spec.exports
          .map((g) => `if (typeof ${g} !== 'undefined') window.${g} = ${g};`)
          .join(' ') + '\n'
      );
      return chunks.join('\n');
    },
    generateBundle() {
      const root = process.cwd();
      for (const asset of ['exceljs.min.js', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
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
