'use strict';
/* Verified public landmark coordinates helper (Tokyo & Kyoto showcase defaults).
   Never stores private addresses or personal itinerary notes. */
(function () {
  const LANDMARK_COORDS = {
    meiji_jingu: [35.6764, 139.6993],
    shibuya_sky: [35.6584, 139.7022],
    sensoji: [35.7148, 139.7967],
    tsukiji_market: [35.6655, 139.7707],
    ginza_itoya: [35.6736, 139.7671],
    teamlab_azabudai: [35.6606, 139.7405],
    tokyo_station: [35.6812, 139.7671],
    kyoto_station: [34.9858, 135.7588],
    kiyomizu_dera: [34.9949, 135.7850],
    gion_hanamikoji: [35.0037, 135.7751],
    fushimi_inari: [34.9671, 135.7727],
    arashiyama_bamboo: [35.0168, 135.6713],
    nishiki_market: [35.0050, 135.7649]
  };

  const prev = window.applySeedPatches;
  window.applySeedPatches = function (tr) {
    let changed = typeof prev === 'function' ? prev(tr) : false;
    if (!tr || !Array.isArray(tr.spots)) return changed;
    for (const s of tr.spots) {
      if (s && !Number.isFinite(s.lat) && LANDMARK_COORDS[s.id]) {
        const [lat, lon] = LANDMARK_COORDS[s.id];
        s.lat = lat;
        s.lon = lon;
        changed = true;
      }
    }
    return changed;
  };
})();
