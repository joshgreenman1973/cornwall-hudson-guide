/* ============================================================
   3D map: up to 50 miles around the house (5, 10, 20 or 50).
   MapLibre GL + USGS-derived terrain tiles + OpenFreeMap (OSM)
   vector tiles + the guide's own listings from data.js.
   ============================================================ */
(function () {
  'use strict';

  // Center of the house's two FEMA USA Structures footprints (area-weighted); ground ~820 ft per USGS EPQS.
  var HOME = { lat: 41.420006, lon: -74.016329 };
  var RADIUS_MAX = 50, RADIUS_MI = 50;   // the circle can be set to 5, 10, 20 or 50 miles
  var TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var FONT = ['Noto Sans Regular'];
  var FONT_B = ['Noto Sans Bold'];

  var CATS = {
    eat:         { label: 'Eat & drink',         color: '#ff6a45' },
    nature:      { label: 'The outdoors',        color: '#3fd68f' },
    water:       { label: 'On the water',        color: '#3cc8d8' },
    history:     { label: 'History',             color: '#e3c58f' },
    arts:        { label: 'Arts & culture',      color: '#ffd23f' },
    kids:        { label: 'Kids & families',     color: '#ff6fae' },
    curiosities: { label: 'Curiosities',         color: '#00e5c0' },
    movies:      { label: 'Movies',              color: '#9fb2ff' },
    shopping:    { label: 'Shopping',            color: '#5b86ff' },
    home:        { label: 'Home & hardware',     color: '#ff9f2e' },
    services:    { label: 'Repairs & services',  color: '#c98a5a' },
    essentials:  { label: 'Everyday essentials', color: '#b79bff' },
    health:      { label: 'Healthcare',          color: '#9cf0cf' },
    civic:       { label: 'Getting set up',      color: '#f2f3ef' },
    spectrum:    { label: 'Disability services', color: '#d4ff5b' }
  };

  // ---------- geometry helpers ----------
  var toR = Math.PI / 180;
  function miles(lat, lon) {
    var R = 3958.8, dLat = (lat - HOME.lat) * toR, dLon = (lon - HOME.lon) * toR;
    var a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(HOME.lat * toR) * Math.cos(lat * toR) * Math.pow(Math.sin(dLon / 2), 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function bearingFromHome(lat, lon) {
    var y = Math.sin((lon - HOME.lon) * toR) * Math.cos(lat * toR);
    var x = Math.cos(HOME.lat * toR) * Math.sin(lat * toR) - Math.sin(HOME.lat * toR) * Math.cos(lat * toR) * Math.cos((lon - HOME.lon) * toR);
    return (Math.atan2(y, x) / toR + 360) % 360;
  }
  function bearingBetween(lat1, lon1, lat2, lon2) {
    var y = Math.sin((lon2 - lon1) * toR) * Math.cos(lat2 * toR);
    var x = Math.cos(lat1 * toR) * Math.sin(lat2 * toR) - Math.sin(lat1 * toR) * Math.cos(lat2 * toR) * Math.cos((lon2 - lon1) * toR);
    return (Math.atan2(y, x) / toR + 360) % 360;
  }
  function milesBetween(lat1, lon1, lat2, lon2) {
    var dLat = (lat2 - lat1) * toR, dLon = (lon2 - lon1) * toR;
    var a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.pow(Math.sin(dLon / 2), 2);
    return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  var DIRS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast',
    'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
  function where(lat, lon) {
    var m = miles(lat, lon);
    if (m < 0.1) return 'at the house';
    var d = DIRS[Math.round(bearingFromHome(lat, lon) / 22.5) % 16];
    return (m < 10 ? m.toFixed(1) : Math.round(m)) + ' mi ' + d + ' of the house';
  }
  function destination(lat, lon, brgDeg, distMi) {
    var R = 3958.8, d = distMi / R, b = brgDeg * toR, p1 = lat * toR, l1 = lon * toR;
    var p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [l2 / toR, p2 / toR];
  }
  function ring(mi) {
    var pts = [];
    for (var i = 0; i <= 180; i++) pts.push(destination(HOME.lat, HOME.lon, i * 2, mi));
    return pts;
  }
  function fmtFt(m) { return Math.round(m * 3.28084).toLocaleString('en-US'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mapsUrl(p) {
    var dest = p.address ? (p.name + ', ' + p.address) : (p.lat + ',' + p.lon);
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest);
  }

  // ---------- guide places ----------
  var D = window.DATA || {};
  var places = [];
  Object.keys(CATS).forEach(function (k) {
    (D[k] || []).forEach(function (p) {
      if (!p || p.lat == null || p.lon == null) return;
      var m = miles(p.lat, p.lon);
      if (m > RADIUS_MAX) return;
      places.push({ p: p, cat: k, mi: m });
    });
  });
  var counts = {};
  function countPlaces() {
    counts = {};
    places.forEach(function (x) { if (x.mi <= RADIUS_MI) counts[x.cat] = (counts[x.cat] || 0) + 1; });
  }
  countPlaces();
  var placesGeo = {
    type: 'FeatureCollection',
    features: places.map(function (x, i) {
      return { type: 'Feature', id: i, properties: { i: i, name: x.p.name, cat: x.cat, color: CATS[x.cat].color, mi: x.mi },
        geometry: { type: 'Point', coordinates: [x.p.lon, x.p.lat] } };
    })
  };

  document.getElementById('lede').textContent =
    'The guide’s ' + places.length + ' places inside the circle are pinned and colored by section. ' +
    'Drag sideways to spin the view all the way around and up or down to tilt it; switch to \u201cMoves it\u201d to slide the map instead. Scroll or pinch to zoom. Click anywhere for its elevation, or to stand there and look around.';

  // ---------- rings + mask (rebuilt when the radius changes) ----------
  var RING_SETS = { 5: [1, 2, 3, 4, 5], 10: [2, 4, 6, 8, 10], 20: [5, 10, 15, 20], 50: [10, 20, 30, 40, 50] };
  function fc(features) { return { type: 'FeatureCollection', features: features }; }
  function ringsFor(R) {
    return fc(RING_SETS[R].map(function (mi) {
      return { type: 'Feature', properties: { mi: mi, outer: mi === R }, geometry: { type: 'LineString', coordinates: ring(mi) } };
    }));
  }
  function ringLabelsFor(R) {
    var f = [];
    RING_SETS[R].forEach(function (mi) {
      [0, 90, 180, 270].forEach(function (b) {
        f.push({ type: 'Feature', properties: { t: mi + ' mi' }, geometry: { type: 'Point', coordinates: destination(HOME.lat, HOME.lon, b, mi) } });
      });
    });
    return fc(f);
  }
  // Big N/E/S/W letters on the ground just outside the circle
  function cardinalsFor(R) {
    return fc([['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(function (c) {
      return { type: 'Feature', properties: { t: c[0] }, geometry: { type: 'Point', coordinates: destination(HOME.lat, HOME.lon, c[1], R * 1.08) } };
    }));
  }
  function maskFor(R) {
    return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [
      [[-80, 36], [-68, 36], [-68, 46], [-80, 46], [-80, 36]],
      ring(R).slice().reverse()
    ] } };
  }
  function insideFor(R) { return ['within', { type: 'Polygon', coordinates: [ring(R)] }]; }
  var sW, nE;
  function setBounds(R) {
    var b = Math.max(R, 20) * 1.9;
    nE = destination(HOME.lat, HOME.lon, 45, b); sW = destination(HOME.lat, HOME.lon, 225, b);
  }
  setBounds(RADIUS_MI);

  // ---------- towns and landmarks in every direction ----------
  // [name, lat, lon, tier]. Coordinates checked against OpenStreetMap (Nominatim), November 2026; the house-to-place
  // bearings and distances are computed. Tier 1 wins when labels collide. Places outside the circle get a pointer at
  // its edge; in the standing view every one is hung over the skyline at its compass bearing from the spot.
  var FAR = [
    ['New York City', 40.7484, -73.9857, 1], ['One World Trade Center', 40.713, -74.0132, 2], ['George Washington Bridge', 40.8517, -73.9527, 2],
    ['Yonkers', 40.9312, -73.8987, 1], ['White Plains', 41.034, -73.7629, 1], ['Nyack', 41.0911, -73.9197, 2],
    ['Tappan Zee (Cuomo) Bridge', 41.0706, -73.8732, 2], ['Newark', 40.7357, -74.1724, 1], ['Paterson', 40.9168, -74.1718, 1],
    ['Morristown', 40.797, -74.481, 2], ['JFK Airport', 40.6429, -73.7794, 2], ['Sandy Hook', 40.4617, -74.002, 2],
    ['Philadelphia', 39.9527, -75.1635, 1], ['Stamford', 41.0534, -73.5387, 1], ['Bridgeport', 41.1793, -73.1888, 1],
    ['New Haven', 41.3082, -72.9251, 1], ['Danbury', 41.3948, -73.454, 1], ['Hartford', 41.7662, -72.6733, 1],
    ['Boston', 42.3588, -71.0578, 1], ['Mount Greylock', 42.6373, -73.166, 2], ['Great Barrington', 42.1939, -73.3628, 2],
    ['Poughkeepsie', 41.7066, -73.9284, 1], ['Kingston', 41.9288, -74.0024, 1], ['Albany', 42.6512, -73.755, 1],
    ['Mohonk Mountain House', 41.7685, -74.1557, 2], ['Slide Mountain', 41.9992, -74.3859, 1], ['Hunter Mountain', 42.1779, -74.2304, 2],
    ['Monticello', 41.6556, -74.6893, 2], ['Middletown', 41.4501, -74.4165, 1], ['Port Jervis', 41.3751, -74.6927, 2],
    ['High Point Monument', 41.321, -74.6616, 2], ['Delaware Water Gap', 40.9845, -75.144, 2], ['Scranton', 41.4087, -75.6621, 1],
    ['Trenton', 40.2203, -74.7659, 1], ['Allentown', 40.6023, -75.4716, 1], ['Springfield', 42.1019, -72.5887, 1],
    ['Hudson', 42.2529, -73.791, 2], ['Binghamton', 42.0987, -75.9125, 1], ['Waterbury', 41.5541, -73.0436, 2],
    ['Huntington', 40.8682, -73.4257, 2], ['Atlantic City', 39.3643, -74.4229, 1], ['Cooperstown', 42.7006, -74.9243, 2],
    ['Oneonta', 42.4535, -75.063, 2], ['Wilkes-Barre', 41.2465, -75.8817, 1], ['Port Jefferson', 40.9465, -73.0691, 2]
  ];
  function farFor(R) {
    var f = [];
    FAR.forEach(function (p) {
      var m = miles(p[1], p[2]);
      if (m <= R * 1.04) return;
      var b = bearingFromHome(p[1], p[2]);
      f.push({ type: 'Feature', properties: { k: 'spoke' }, geometry: { type: 'LineString',
        coordinates: [destination(HOME.lat, HOME.lon, b, R), destination(HOME.lat, HOME.lon, b, R * 1.16)] } });
      f.push({ type: 'Feature', properties: { k: 'label', name: p[0], mi: Math.round(m), tier: p[3] },
        geometry: { type: 'Point', coordinates: destination(HOME.lat, HOME.lon, b, R * 1.24) } });
    });
    return fc(f);
  }

  // ---------- contours (computed in the browser from the same terrain tiles) ----------
  var dem = new mlcontour.DemSource({ url: TERRARIUM, encoding: 'terrarium', maxzoom: 13, worker: true });
  dem.setupMaplibre(maplibregl);
  var contourTiles = dem.contourProtocolUrl({
    multiplier: 3.28084,                       // feet
    thresholds: { 10: [400, 2000], 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100] },
    elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours'
  });

  // Only label what's inside the circle (points only; 'within' takes a polygon).
  var INSIDE = insideFor(RADIUS_MI);
  var MAJOR = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];
  var style = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      terrain: { type: 'raster-dem', tiles: [TERRARIUM], encoding: 'terrarium', tileSize: 256, maxzoom: 15,
        attribution: 'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a> (USGS 3DEP)' },
      shade: { type: 'raster-dem', tiles: [TERRARIUM], encoding: 'terrarium', tileSize: 256, maxzoom: 15 },
      contours: { type: 'vector', tiles: [contourTiles], maxzoom: 15 },
      aerial: { type: 'raster', tileSize: 256, maxzoom: 19,
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Aerial: Esri, Maxar, Earthstar Geographics' },
      // 1-meter bare-earth LiDAR (USGS 3DEP), shaded from several light directions, drawn by USGS on request
      lidar: { type: 'raster', tileSize: 256, minzoom: 11, maxzoom: 17,
        tiles: ['https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png&renderingRule=%7B%22rasterFunction%22%3A%22Hillshade%20Multidirectional%22%7D&f=image'],
        attribution: 'LiDAR: USGS 3D Elevation Program' },
      rings: { type: 'geojson', data: ringsFor(RADIUS_MI) },
      ringLabels: { type: 'geojson', data: ringLabelsFor(RADIUS_MI) },
      cardinals: { type: 'geojson', data: cardinalsFor(RADIUS_MI) },
      mask: { type: 'geojson', data: maskFor(RADIUS_MI) },
      far: { type: 'geojson', data: farFor(RADIUS_MI) },
      places: { type: 'geojson', data: placesGeo }
    },
    sky: {
      'sky-color': '#0b0e12', 'horizon-color': '#2b333a', 'fog-color': '#151916',
      'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0
    },
    terrain: { source: 'terrain', exaggeration: 1.5 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#151815' } },
      { id: 'wood', type: 'fill', source: 'ofm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'],
        paint: { 'fill-color': '#17241a' } },
      { id: 'wet', type: 'fill', source: 'ofm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wetland'],
        paint: { 'fill-color': '#1a2a2c' } },
      { id: 'built', type: 'fill', source: 'ofm', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]],
        paint: { 'fill-color': '#1e1f1c' } },
      { id: 'aerial', type: 'raster', source: 'aerial', layout: { visibility: 'none' }, paint: { 'raster-saturation': -0.15 } },
      { id: 'hillshade', type: 'hillshade', source: 'shade',
        paint: { 'hillshade-exaggeration': 0.75, 'hillshade-shadow-color': 'rgba(0,0,0,0.75)',
          'hillshade-highlight-color': 'rgba(255,255,240,0.32)', 'hillshade-accent-color': 'rgba(0,0,0,0.25)',
          'hillshade-illumination-direction': 315 } },
      { id: 'lidar', type: 'raster', source: 'lidar', minzoom: 11, layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0.92, 'raster-contrast': 0.45, 'raster-brightness-min': 0.02, 'raster-brightness-max': 0.5, 'raster-fade-duration': 200 } },
      { id: 'park', type: 'fill', source: 'ofm', 'source-layer': 'park',
        paint: { 'fill-color': '#3fd68f', 'fill-opacity': 0.05 } },
      { id: 'park-line', type: 'line', source: 'ofm', 'source-layer': 'park',
        paint: { 'line-color': '#3fd68f', 'line-opacity': 0.45, 'line-width': 1, 'line-dasharray': [3, 2] } },
      { id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water',
        paint: { 'fill-color': '#1b3366' } },
      { id: 'waterway', type: 'line', source: 'ofm', 'source-layer': 'waterway',
        paint: { 'line-color': '#2f55a8', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 2] } },
      { id: 'contour-minor', type: 'line', source: 'contours', 'source-layer': 'contours', filter: ['all', ['!=', ['get', 'level'], 1], ['>', ['get', 'ele'], 0]],
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.13, 'line-width': 0.7 } },
      { id: 'contour-index', type: 'line', source: 'contours', 'source-layer': 'contours', filter: ['all', ['==', ['get', 'level'], 1], ['>', ['get', 'ele'], 0]],
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.34, 'line-width': 1.1 } },
      { id: 'contour-label', type: 'symbol', source: 'contours', 'source-layer': 'contours', filter: ['all', ['==', ['get', 'level'], 1], ['>', ['get', 'ele'], 0]],
        layout: { 'symbol-placement': 'line', 'text-field': ['concat', ['number-format', ['get', 'ele'], { locale: 'en-US' }], ' ft'],
          'text-font': FONT, 'text-size': 10.5, 'symbol-spacing': 340 },
        paint: { 'text-color': '#c9cec6', 'text-halo-color': '#151815', 'text-halo-width': 1.4 } },
      { id: 'road-minor', type: 'line', source: 'ofm', 'source-layer': 'transportation', minzoom: 11.5,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
        paint: { 'line-color': '#5d625c', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 2.5] } },
      { id: 'road-major', type: 'line', source: 'ofm', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', MAJOR]],
        paint: { 'line-color': '#a9ada5', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, ['match', ['get', 'class'], ['motorway', 'trunk'], 1.4, 0.6], 15, ['match', ['get', 'class'], ['motorway', 'trunk'], 5, 3]] } },
      { id: 'rail', type: 'line', source: 'ofm', 'source-layer': 'transportation', minzoom: 10,
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': '#8a8f88', 'line-width': 1, 'line-dasharray': [3, 2] } },
      { id: 'trail', type: 'line', source: 'ofm', 'source-layer': 'transportation', minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]],
        paint: { 'line-color': '#ff9f2e', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 1.8], 'line-dasharray': [2, 1.5] } },
      { id: 'buildings', type: 'fill-extrusion', source: 'ofm', 'source-layer': 'building', minzoom: 12.5,
        paint: { 'fill-extrusion-color': '#e4e1d6',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.5, 0.92] } },
      { id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#000000', 'fill-opacity': 0.5 } },
      { id: 'rings', type: 'line', source: 'rings',
        paint: { 'line-color': '#f2f3ef', 'line-opacity': ['case', ['get', 'outer'], 0.85, 0.4],
          'line-width': ['case', ['get', 'outer'], 1.6, 1], 'line-dasharray': [3, 3] } },
      { id: 'ring-labels', type: 'symbol', source: 'ringLabels',
        layout: { 'text-field': ['get', 't'], 'text-font': FONT_B, 'text-size': 12, 'text-allow-overlap': false },
        paint: { 'text-color': '#f2f3ef', 'text-halo-color': '#111311', 'text-halo-width': 1.6 } },
      { id: 'cardinals', type: 'symbol', source: 'cardinals',
        layout: { 'text-field': ['get', 't'], 'text-font': FONT_B, 'text-size': 40, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': ['case', ['==', ['get', 't'], 'N'], '#ff6a45', '#f2f3ef'], 'text-halo-color': '#111311', 'text-halo-width': 2.5 } },
      { id: 'far-spoke', type: 'line', source: 'far', filter: ['==', ['get', 'k'], 'spoke'],
        paint: { 'line-color': '#e9d8a6', 'line-opacity': 0.75, 'line-width': 1.4 } },
      { id: 'far-label', type: 'symbol', source: 'far', filter: ['==', ['get', 'k'], 'label'],
        layout: { 'text-field': ['format', ['get', 'name'], { 'text-font': ['literal', FONT_B] }, '\n', {},
            ['concat', ['to-string', ['get', 'mi']], ' mi'], { 'font-scale': 0.85 }],
          'text-font': FONT, 'text-size': 12, 'text-max-width': 9, 'symbol-sort-key': ['+', ['*', ['get', 'tier'], 1000], ['get', 'mi']] },
        paint: { 'text-color': '#e9d8a6', 'text-halo-color': '#111311', 'text-halo-width': 1.6 } },
      { id: 'water-name', type: 'symbol', source: 'ofm', 'source-layer': 'water_name',
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12.5, 'text-letter-spacing': 0.05 },
        paint: { 'text-color': '#8fb0ff', 'text-halo-color': '#111311', 'text-halo-width': 1.2 } },
      { id: 'waterway-name', type: 'symbol', source: 'ofm', 'source-layer': 'waterway', minzoom: 12,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 },
        paint: { 'text-color': '#8fb0ff', 'text-halo-color': '#111311', 'text-halo-width': 1.2 } },
      { id: 'road-name', type: 'symbol', source: 'ofm', 'source-layer': 'transportation_name', minzoom: 13,
        filter: ['in', ['get', 'class'], ['literal', MAJOR.concat(['minor'])]],
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 },
        paint: { 'text-color': '#bfc3bb', 'text-halo-color': '#111311', 'text-halo-width': 1.3 } },
      { id: 'osm-poi', type: 'circle', source: 'ofm', 'source-layer': 'poi', minzoom: 14,
        paint: { 'circle-radius': 2.6, 'circle-color': '#a2a8a1', 'circle-stroke-color': '#111311', 'circle-stroke-width': 1 } },
      { id: 'osm-poi-label', type: 'symbol', source: 'ofm', 'source-layer': 'poi', minzoom: 14.5,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 10.5, 'text-anchor': 'left', 'text-offset': [0.6, 0], 'text-optional': true },
        paint: { 'text-color': '#a2a8a1', 'text-halo-color': '#111311', 'text-halo-width': 1.2 } },
      { id: 'peak-dot', type: 'circle', source: 'ofm', 'source-layer': 'mountain_peak', minzoom: 9,
        filter: ['all', ['==', ['get', 'class'], 'peak'], ['has', 'name'], INSIDE],
        paint: { 'circle-radius': 3.2, 'circle-color': '#f2f3ef', 'circle-stroke-color': '#111311', 'circle-stroke-width': 1.2 } },
      { id: 'peak-label', type: 'symbol', source: 'ofm', 'source-layer': 'mountain_peak', minzoom: 9,
        filter: ['all', ['==', ['get', 'class'], 'peak'], ['has', 'name'], INSIDE],
        layout: { 'text-field': ['case', ['has', 'ele_ft'],
            ['format', ['get', 'name'], { 'text-font': ['literal', FONT_B] }, '\n', {}, ['concat', ['number-format', ['get', 'ele_ft'], { locale: 'en-US' }], ' ft'], { 'font-scale': 0.85 }],
            ['get', 'name']],
          'text-font': FONT, 'text-size': 12.5, 'text-anchor': 'bottom', 'text-offset': [0, -0.5],
          'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'ele_ft'], 0]] },
        paint: { 'text-color': '#f2f3ef', 'text-halo-color': '#111311', 'text-halo-width': 1.5 } },
      { id: 'place-small', type: 'symbol', source: 'ofm', 'source-layer': 'place', minzoom: 10.5,
        filter: ['all', ['in', ['get', 'class'], ['literal', ['village', 'hamlet', 'suburb', 'neighbourhood']]], INSIDE],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12.5 },
        paint: { 'text-color': '#e7e9e3', 'text-halo-color': '#111311', 'text-halo-width': 1.6 } },
      { id: 'place-town', type: 'symbol', source: 'ofm', 'source-layer': 'place',
        filter: ['all', ['in', ['get', 'class'], ['literal', ['city', 'town']]], INSIDE],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 13, 13, 17] },
        paint: { 'text-color': '#ffffff', 'text-halo-color': '#111311', 'text-halo-width': 1.8 } },
      { id: 'places', type: 'circle', source: 'places',
        paint: { 'circle-color': ['get', 'color'],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 13, 6, 16, 8],
          'circle-stroke-color': '#111311', 'circle-stroke-width': 1.5 } },
      { id: 'places-label', type: 'symbol', source: 'places', minzoom: 12.5,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_B, 'text-size': 12, 'text-anchor': 'left',
          'text-offset': [0.8, 0], 'text-optional': true, 'text-max-width': 12 },
        paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#111311', 'text-halo-width': 1.6 } }
    ]
  };

  var VIEWS = {
    start: { center: [-74.008, 41.437], zoom: 12.8, pitch: 68, bearing: 24 },
    house: { center: [HOME.lon, HOME.lat], zoom: 15.3, pitch: 62, bearing: 20 },
    north: { center: [-73.99, 41.47], zoom: 11.9, pitch: 74, bearing: 12 },
    south: { center: [-73.975, 41.405], zoom: 12.1, pitch: 74, bearing: 168 },
    all:   { center: [HOME.lon, HOME.lat - 0.1], zoom: 8.03, pitch: 45, bearing: 0 }
  };

  var map;
  try {
    map = new maplibregl.Map({
      container: 'map', style: style, center: VIEWS.start.center, zoom: VIEWS.start.zoom,
      pitch: VIEWS.start.pitch, bearing: VIEWS.start.bearing, maxPitch: 82, minZoom: 7, maxZoom: 18,
      maxBounds: [sW, nE], attributionControl: { compact: true,
        customAttribution: '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' }
    });
  } catch (e) {
    document.getElementById('loading').textContent = 'This browser could not start the 3D map (it needs WebGL).';
    return;
  }
  // Keep views centered in the part of the map the side panel doesn't cover.
  if (window.matchMedia('(min-width: 701px)').matches) map.setPadding({ left: 350, top: 0, right: 0, bottom: 0 });
  window.__map = map; // handy for debugging in the console
  // "Go to the house" button, top right above the zoom controls
  function goHouse() {
    stopSpin(); leaveSpot(false); popup.remove();
    flyGround({ center: [HOME.lon, HOME.lat], zoom: 17, pitch: 50, bearing: map.getBearing(), duration: 2400, essential: true });
  }
  map.addControl({
    onAdd: function () {
      var d = document.createElement('div');
      d.className = 'maplibregl-ctrl house-ctrl';
      d.innerHTML = '<button type="button" title="Zoom in on the house and center it">Go to the house</button>';
      d.firstChild.addEventListener('click', goHouse);
      return d;
    },
    onRemove: function () {}
  }, 'top-right');
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-right');

  // house marker
  var hm = document.createElement('div');
  hm.className = 'house';
  hm.innerHTML = '<span class="tag">The house</span><span class="stem"></span><span class="dot"></span>';
  new maplibregl.Marker({ element: hm, anchor: 'bottom' }).setLngLat([HOME.lon, HOME.lat]).addTo(map);
  hm.querySelector('.tag').addEventListener('click', function (e) { e.stopPropagation(); goHouse(); });

  var loading = document.getElementById('loading');
  map.once('idle', function () { loading.hidden = true; });
  map.on('error', function (e) { if (window.console) console.warn('map error', e && e.error); });

  // ---------- elevation ----------
  var exag = 1.5;
  function elevAt(lngLat) {
    var z = map.queryTerrainElevation(lngLat);
    return z == null ? null : z / exag;
  }

  var readout = document.getElementById('readout');
  var pending = null, queued = false;
  var tip = document.getElementById('tip'), pendingPt = null;
  map.on('mousemove', function (e) {
    if (picking) { tip.hidden = true; return; }
    if (vp) { tip.hidden = true; lookAt(e.point); return; }
    pending = e.lngLat; pendingPt = e.point;
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      var ll = pending, pt = pendingPt; queued = false;
      if (!ll) return;
      var z = elevAt(ll);
      readout.innerHTML = (z == null ? '' : '<b>' + fmtFt(z) + ' ft</b> &nbsp;·&nbsp; ') + esc(where(ll.lat, ll.lng));
      // structure tooltip
      if (poiAt(pt)) { tip.hidden = true; map.getCanvas().style.cursor = 'pointer'; return; }
      var b = buildingAt(pt, ll);
      if (b) {
        tip.innerHTML = buildingHTML(b);
        tip.hidden = false;
        var x = pt.x + 16, y = pt.y + 16, w = tip.offsetWidth, h = tip.offsetHeight;
        if (x + w > window.innerWidth - 8) x = pt.x - w - 16;
        if (y + h > window.innerHeight - 8) y = pt.y - h - 16;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
        map.getCanvas().style.cursor = 'pointer';
      } else {
        tip.hidden = true; map.getCanvas().style.cursor = '';
      }
    });
  });
  map.getCanvasContainer().addEventListener('mouseleave', function () { tip.hidden = true; });

  // ---------- structures ----------
  // OpenStreetMap building outlines carry almost no attributes (and the tiles merge many outlines
  // into one feature), so find the single outline under the cursor and describe it from what's
  // around it: the house, guide places, named OSM places and street numbers inside it.
  function pip(pt, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function ringAreaM2(ring) {
    var kx = 111320 * Math.cos(ring[0][1] * toR), ky = 110540, a = 0;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * kx * ring[i][1] * ky - ring[i][0] * kx * ring[j][1] * ky;
    return Math.abs(a / 2);
  }
  function ringCenter(ring) {
    var x = 0, y = 0;
    ring.forEach(function (p) { x += p[0]; y += p[1]; });
    return [x / ring.length, y / ring.length];
  }
  function nearRing(pt, ring, c, m) {
    if (pip(pt, ring)) return true;
    var dx = (pt[0] - c[0]) * 111320 * Math.cos(c[1] * toR), dy = (pt[1] - c[1]) * 110540;
    return Math.sqrt(dx * dx + dy * dy) < m;
  }
  function buildingAt(point, ll) {
    if (!map.getLayer('buildings') || map.getLayoutProperty('buildings', 'visibility') === 'none' || map.getZoom() < 13) return null;
    var hits = map.queryRenderedFeatures(point, { layers: ['buildings'] });
    if (!hits.length) return null;
    // The tiles merge many outlines into one feature, and in a tilted view the ground point under the
    // cursor sits behind the building. So draw each nearby outline on screen (footprint and roof) and
    // keep the one the cursor is actually over, nearest the viewer.
    var kx = 111320 * Math.cos(ll.lat * toR), ky = 110540, pick = null, pickY = -1e9;
    hits.forEach(function (f) {
      var g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      var h = f.properties.render_height == null ? 6 : f.properties.render_height;
      polys.forEach(function (pl) {
        var r = pl[0], c = ringCenter(r), dx = (c[0] - ll.lng) * kx, dy = (c[1] - ll.lat) * ky;
        if (dx * dx + dy * dy > 300 * 300) return;
        var scr = r.map(function (q) { var s2 = map.project(q); return [s2.x, s2.y]; });
        var c0 = map.project(c), c1 = map.project([c[0] + 1 / kx, c[1]]);
        var ppm = Math.hypot(c1.x - c0.x, c1.y - c0.y);            // screen pixels per meter there
        var lift = h * ppm * Math.sin(map.getPitch() * toR);       // how far up the roof is drawn
        var hit = false;
        for (var k = 0; k <= 4 && !hit; k++) {
          var off = lift * k / 4;
          hit = pip([point.x, point.y + off], scr);
        }
        if (hit && c0.y > pickY) { pickY = c0.y; pick = { ring: r, h: f.properties.render_height }; }
      });
    });
    if (!pick) return null;
    var ring = pick.ring;
    var c = ringCenter(ring), names = [], kinds = [], nums = [];
    places.forEach(function (x) { if (nearRing([x.p.lon, x.p.lat], ring, c, 20)) names.push({ n: x.p.name, k: CATS[x.cat].label, guide: true }); });
    var seen = {};
    map.querySourceFeatures('ofm', { sourceLayer: 'poi' }).forEach(function (q) {
      var pc = q.geometry.coordinates, nm = q.properties.name;
      if (!nm || seen[nm] || q.geometry.type !== 'Point' || !nearRing(pc, ring, c, 0)) return;
      seen[nm] = 1; names.push({ n: nm, k: String(q.properties.subclass || q.properties.class || '').replace(/_/g, ' ') });
    });
    map.querySourceFeatures('ofm', { sourceLayer: 'housenumber' }).forEach(function (q) {
      var hn = q.properties.housenumber;
      if (hn && nums.indexOf(hn) < 0 && q.geometry.type === 'Point' && pip(q.geometry.coordinates, ring)) nums.push(hn);
    });
    return { ring: ring, c: c, h: pick.h, area: ringAreaM2(ring) * 10.7639,
      isHouse: pip([HOME.lon, HOME.lat], ring) || nearRing([HOME.lon, HOME.lat], ring, c, 8), names: names, nums: nums };
  }
  function buildingHTML(b) {
    var title = b.isHouse ? 'The house' : (b.names.length ? b.names[0].n : 'Building');
    var kind = b.isHouse ? '10 Abbott Lane' : (b.names.length ? b.names[0].k : '');
    var lines = [];
    if (b.nums.length && !b.isHouse) lines.push('No. ' + b.nums.slice(0, 3).join(', '));
    if (b.names.length > 1) lines.push('Also here: ' + b.names.slice(1, 4).map(function (n) { return n.n; }).join('; '));
    lines.push('Footprint about ' + (Math.round(b.area / 10) * 10).toLocaleString('en-US') + ' sq ft');
    lines.push(b.h == null || b.h === 5 ? 'Height not recorded; drawn at a standard height'
      : 'About ' + Math.round(b.h * 3.28084) + ' ft tall, per OpenStreetMap');
    var z = elevAt({ lng: b.c[0], lat: b.c[1] });
    var bm = miles(b.c[1], b.c[0]);
    var loc = b.isHouse ? '' : (bm < 0.1 ? 'about ' + (Math.round(bm * 5280 / 10) * 10) + ' ft from the house' : where(b.c[1], b.c[0])) + ' · ';
    lines.push(loc + (z != null ? 'ground about ' + fmtFt(z) + ' ft' : ''));
    return '<b>' + esc(title) + '</b>' + (kind ? '<span class="k">' + esc(kind) + '</span>' : '') +
      lines.map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('');
  }

  // ---------- popups ----------
  // The popup closes itself on a map click, which would also swallow the next popup opened by that
  // same click, so the click handler below closes it instead.
  var popup = new maplibregl.Popup({ maxWidth: '300px', offset: 10, closeOnClick: false });
  function standBtn(lng, lat) {
    return '<button class="stand" type="button" data-lng="' + lng + '" data-lat="' + lat + '">Stand here and look around</button>';
  }
  function placePopup(i) {
    var x = places[i], p = x.p, c = CATS[x.cat];
    var links = '<a href="' + mapsUrl(p) + '" target="_blank" rel="noopener">Directions ↗</a>' +
      (p.web ? '<a href="' + esc(p.web) + '" target="_blank" rel="noopener">Website ↗</a>' : '');
    var z = elevAt({ lng: p.lon, lat: p.lat });
    popup.setLngLat([p.lon, p.lat]).setHTML(
      '<div class="pp"><span class="cat" style="color:' + c.color + '">' + esc(c.label) + '</span>' +
      '<b>' + esc(p.name) + '</b>' +
      '<div class="sub">' + esc([p.town, p.kind].filter(Boolean).join(' · ')) + '<br>' + esc(where(p.lat, p.lon)) +
      (z != null ? ' · about ' + fmtFt(z) + ' ft up' : '') + '</div>' +
      (p.blurb ? '<p>' + esc(p.blurb) + '</p>' : '') +
      '<div class="links">' + links + '</div>' + standBtn(p.lon, p.lat) + '</div>').addTo(map);
  }
  // Everything with a name on the map can be clicked: guide places, peaks, OpenStreetMap points of
  // interest, towns and hamlets, and named water. Dots and their labels both count, and the click
  // reaches a few pixels around the cursor so small dots are easy to hit.
  var CLICKABLE = ['places-label', 'places', 'peak-label', 'peak-dot', 'osm-poi-label', 'osm-poi',
    'place-town', 'place-small', 'water-name', 'waterway-name'];
  var PLACE_KIND = { city: 'City', town: 'Town', village: 'Village', hamlet: 'Hamlet', suburb: 'Neighborhood', neighbourhood: 'Neighborhood' };
  function poiAt(pt) {
    var layers = CLICKABLE.filter(function (id) { return map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none'; });
    var r = 7, hits = map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: layers });
    var best = null, bestKey = 1e9;
    hits.forEach(function (f) {
      if (!f.properties.name && f.layer.id !== 'places' && f.layer.id !== 'places-label') return;
      var d = 0;
      if (f.geometry.type === 'Point') { var q = map.project(f.geometry.coordinates); d = Math.hypot(q.x - pt.x, q.y - pt.y); }
      var key = CLICKABLE.indexOf(f.layer.id) * 100 + d;
      if (key < bestKey) { bestKey = key; best = f; }
    });
    return best;
  }
  function elevLine(lng, lat) {
    var z = elevAt({ lng: lng, lat: lat });
    return z == null ? '' : ' · about ' + fmtFt(z) + ' ft up';
  }
  function dirLink(lng, lat) {
    return '<div class="links"><a href="https://www.google.com/maps/dir/?api=1&destination=' + lat.toFixed(6) + ',' + lng.toFixed(6) +
      '" target="_blank" rel="noopener">Directions ↗</a></div>';
  }
  function poiPopup(f, clickLL) {
    var pr = f.properties, id = f.layer.id;
    var ll = f.geometry.type === 'Point' ? f.geometry.coordinates : [clickLL.lng, clickLL.lat];
    var lng = ll[0], lat = ll[1], kind, sub, extra = '';
    if (id === 'places' || id === 'places-label') return placePopup(pr.i);
    if (id === 'peak-dot' || id === 'peak-label') {
      kind = 'Peak';
      sub = (pr.ele_ft ? Number(pr.ele_ft).toLocaleString('en-US') + ' ft (OpenStreetMap) · ' : '') + esc(where(lat, lng));
    } else if (id === 'osm-poi' || id === 'osm-poi-label') {
      kind = String(pr.subclass || pr['class'] || 'Place').replace(/_/g, ' ');
      kind = kind.charAt(0).toUpperCase() + kind.slice(1);
      sub = esc(where(lat, lng)) + elevLine(lng, lat) + '<br>From OpenStreetMap; not checked for the guide';
      extra = dirLink(lng, lat);
    } else if (id === 'place-town' || id === 'place-small') {
      kind = PLACE_KIND[pr['class']] || 'Place';
      sub = esc(where(lat, lng)) + elevLine(lng, lat);
      extra = dirLink(lng, lat);
    } else {
      kind = id === 'water-name' ? 'Water' : 'Stream';
      sub = 'Label at ' + esc(where(lat, lng));
    }
    popup.setLngLat([lng, lat]).setHTML('<div class="pp"><span class="cat">' + esc(kind) + '</span><b>' + esc(pr.name) + '</b><div class="sub">' +
      sub + '</div>' + extra + standBtn(lng, lat) + '</div>').addTo(map);
    tip.hidden = true;
  }
  map.on('click', function (e) {
    if (suppressClick) { suppressClick = false; return; }
    if (picking) { standAt(e.lngLat.lng, e.lngLat.lat); return; }
    popup.remove();
    var f = poiAt(e.point);
    if (f) return poiPopup(f, e.lngLat);
    var bld = buildingAt(e.point, e.lngLat);
    if (bld) {
      popup.setLngLat(e.lngLat).setHTML('<div class="pp bld">' + buildingHTML(bld) + standBtn(e.lngLat.lng, e.lngLat.lat) + '</div>').addTo(map);
      tip.hidden = true;
      return;
    }
    var z = elevAt(e.lngLat);
    popup.setLngLat(e.lngLat).setHTML('<div class="pp"><b>' + (z == null ? 'Elevation loading' : 'About ' + fmtFt(z) + ' ft') + '</b><div class="sub">' +
      esc(where(e.lngLat.lat, e.lngLat.lng)) + '<br>' + e.lngLat.lat.toFixed(4) + '° N, ' + Math.abs(e.lngLat.lng).toFixed(4) + '° W</div>' + standBtn(e.lngLat.lng, e.lngLat.lat) + '</div>').addTo(map);
  });

  // Aim the camera at the ground, not at sea level under the mountain.
  // flyTo keeps the camera aimed at the current target height, which on a mountain sits below the
  // ground, so the place ends up high in the frame. Shift the aim point forward along the view
  // direction by the height difference times tan(pitch) so the place lands at the center.
  function flyGround(opts) {
    var c = Array.isArray(opts.center) ? { lng: opts.center[0], lat: opts.center[1] } : opts.center;
    var h = map.queryTerrainElevation(c), e0 = map.getCenterElevation() || 0;
    if (h != null && h > e0) {
      var dMi = (h - e0) * Math.tan((opts.pitch || 0) * toR) / 1609.344;
      var b = opts.bearing != null ? opts.bearing : map.getBearing();
      opts.center = destination(c.lat, c.lng, b, dMi);
    }
    map.flyTo(opts);
  }

  // ---------- views + circling ----------
  var spinning = false, spinBtn = document.getElementById('spin');
  function stopSpin() { spinning = false; spinBtn.classList.remove('on'); }
  function spinStep() {
    if (!spinning) return;
    if (vp) { vp.bearing = (vp.bearing + 0.07) % 360; vpApply(); }
    else map.setBearing((map.getBearing() + 0.07) % 360);
    requestAnimationFrame(spinStep);
  }
  spinBtn.addEventListener('click', function () {
    if (spinning) return stopSpin();
    spinning = true; spinBtn.classList.add('on'); requestAnimationFrame(spinStep);
  });
  ['mousedown', 'touchstart', 'wheel'].forEach(function (ev) {
    map.getCanvasContainer().addEventListener(ev, stopSpin, { passive: true });
  });
  // ---------- drag to spin (a full 360) ----------
  var dragMode = 'spin', drag = null, pointers = 0, mapEl = document.getElementById('map');
  function setDragMode(m) {
    dragMode = m;
    mapEl.classList.toggle('spin-mode', m === 'spin');
    if (m === 'spin') map.dragPan.disable(); else map.dragPan.enable();
    document.querySelectorAll('#dragmode .btn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-drag') === m); });
  }
  document.getElementById('dragmode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-drag]');
    if (b) setDragMode(b.getAttribute('data-drag'));
  });
  var cont = map.getCanvasContainer();
  cont.addEventListener('pointerdown', function (e) {
    pointers++;
    if ((dragMode !== 'spin' && !vp) || e.button !== 0 || pointers > 1) { drag = null; return; }
    drag = { x: e.clientX, y: e.clientY, b: vp ? vp.bearing : map.getBearing(), p: vp ? vp.pitch : map.getPitch(), moved: false };
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.moved = true; mapEl.classList.add('dragging');
    if (vp) {
      // standing: drag the scene the way a hand would turn your head
      vp.bearing = ((drag.b - dx * 0.25 * vp.fov / 70) % 360 + 360) % 360;
      vp.pitch = Math.max(70, Math.min(89.85, drag.p + dy * 0.12 * vp.fov / 70));
      vpApply();
    } else {
      map.jumpTo({ bearing: drag.b - dx * 0.4, pitch: Math.max(0, Math.min(82, drag.p - dy * 0.25)) });
    }
  });
  // A spin ends with a mouse-up, which the map would otherwise read as a click.
  function endDrag() {
    if (drag && drag.moved) { suppressClick = true; setTimeout(function () { suppressClick = false; }, 80); }
    pointers = Math.max(0, pointers - 1); drag = null; mapEl.classList.remove('dragging');
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // facing dial
  var turn = document.getElementById('turn'), facing = document.getElementById('facing');
  function syncTurn() {
    var b = (map.getBearing() + 360) % 360;
    turn.value = Math.round(b) % 360;
    facing.textContent = DIRS[Math.round(b / 22.5) % 16];
  }
  turn.addEventListener('input', function () {
    stopSpin();
    if (vp) { vp.bearing = +turn.value; vpApply(); } else map.setBearing(+turn.value);
  });
  map.on('rotate', syncTurn);
  syncTurn();

  // ---------- compass rose (every view) + heading strip (standing view) ----------
  var roseDial = document.getElementById('roseDial');
  var tape = document.getElementById('tape'), tapeMarks = document.getElementById('tapeMarks'), heading = document.getElementById('heading');
  var LETTERS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  var marks = [];
  for (var a = 0; a < 360; a += 5) {
    var el = document.createElement('span');
    if (LETTERS[a] != null) { el.className = 'lt' + (a % 90 ? ' ic' : '') + (a === 0 ? ' north' : ''); el.textContent = LETTERS[a]; }
    else if (a % 30 === 0) { el.className = 'num'; el.textContent = a; }
    else if (a % 10 === 0) el.className = 'tk';
    else el.className = 'tk mini';
    tapeMarks.appendChild(el); marks.push([a, el]);
  }
  // Compass marks along the skyline in the standing view. For each bearing, the skyline's angle above or
  // below level is found by marching out over the terrain tiles (up to 40 km) and keeping the steepest
  // sight line; results are cached for the spot and eye height and refreshed as detailed tiles load.
  var sky = document.getElementById('sky'), skyMarks = [], skyCache = {}, skyKey = '';
  for (var sa = 0; sa < 360; sa += 5) {
    if (sa % 10 && sa % 45) continue;
    var se = document.createElement('span'), lab = '';
    if (LETTERS[sa] != null) { se.className = 'sl' + (sa % 90 ? ' ic' : '') + (sa === 0 ? ' north' : ''); lab = LETTERS[sa]; }
    else if (sa % 30 === 0) { se.className = 'sn'; lab = sa + '°'; }
    else se.className = 'st';
    se.innerHTML = lab ? '<i>' + lab + '</i>' : '';
    sky.appendChild(se); skyMarks.push([sa, se]);
  }
  function skylineAngle(a) {
    if (skyCache[a] != null) return skyCache[a];
    var A = vp.ground + eyeFt / 3.28084, best = -Math.PI / 2, L = 20;
    while (L < 85000) {
      var q = metersAhead(vp.lat, vp.lng, a, L), z = terrainAt(q);
      if (z != null) { var ang = Math.atan2(z - A, L); if (ang > best) best = ang; }
      L *= 1.05;
    }
    return (skyCache[a] = best);
  }
  function syncSky(w, h) {
    var key = vp.lng + ',' + vp.lat + ',' + vp.ground + ',' + eyeFt;
    if (key !== skyKey) { skyKey = key; skyCache = {}; }
    var t = Math.tan(vp.fov * toR / 2), e0 = (90 - vp.pitch) * toR, ce = Math.cos(e0), sn = Math.sin(e0);
    skyMarks.forEach(function (m) {
      var d = ((m[0] - vp.bearing + 540) % 360 - 180) * toR, el = m[1];
      if (Math.abs(d) > 1.3) { el.style.display = 'none'; return; }
      var al = skylineAngle(m[0]);
      // direction in the viewer's frame (forward, right, up), then into the tilted camera
      var F = Math.cos(al) * Math.cos(d), R = Math.cos(al) * Math.sin(d), U = Math.sin(al);
      var zf = F * ce - U * sn, yc = F * sn + U * ce;
      if (zf <= 0.05) { el.style.display = 'none'; return; }
      var x = w / 2 + R / zf * (h / 2) / t, y = h / 2 - yc / zf * (h / 2) / t;
      if (x < -40 || x > w + 40 || y < 0 || y > h) { el.style.display = 'none'; return; }
      el.style.display = ''; el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    });
  }
  // Towns and landmarks hung over the skyline at their bearing from the spot, stacked in up to four rows
  // when they crowd; tier-1 places claim rows first, then nearer places.
  var farEls = FAR.map(function (f) {
    var el = document.createElement('div');
    el.className = 'fl' + (f[3] === 1 ? ' major' : '');
    el.innerHTML = '<div class="ft"><b>' + esc(f[0]) + '</b> <small></small></div>';
    sky.appendChild(el);
    return { f: f, el: el, ft: el.firstChild, dist: el.querySelector('.ft small'), w: 0, txt: '' };
  });
  function syncFar(w, h) {
    var t = Math.tan(vp.fov * toR / 2), e0 = (90 - vp.pitch) * toR, ce = Math.cos(e0), sn = Math.sin(e0), show = [];
    farEls.forEach(function (o) {
      var f = o.f, m = milesBetween(vp.lat, vp.lng, f[1], f[2]);
      o.el.style.display = 'none';
      if (m < 1.5) return;
      var b = bearingBetween(vp.lat, vp.lng, f[1], f[2]);
      var d = ((b - vp.bearing + 540) % 360 - 180) * toR;
      if (Math.abs(d) > 1.3) return;
      var al = skylineAngle(Math.round(b) % 360);
      var F = Math.cos(al) * Math.cos(d), R = Math.cos(al) * Math.sin(d), U = Math.sin(al);
      var zf = F * ce - U * sn, yc = F * sn + U * ce;
      if (zf <= 0.05) return;
      var x = w / 2 + R / zf * (h / 2) / t, y = h / 2 - yc / zf * (h / 2) / t;
      if (x < 0 || x > w || y < 60 || y > h) return;
      o.x = x; o.y = y; o.m = m; show.push(o);
    });
    show.sort(function (a, b) { return a.f[3] - b.f[3] || a.m - b.m; });
    var rows = [[], [], [], []];
    show.forEach(function (o) {
      var txt = (o.m < 10 ? o.m.toFixed(1) : Math.round(o.m)) + ' mi';
      if (txt !== o.txt) { o.dist.textContent = txt; o.txt = txt; o.w = 0; }
      o.el.style.display = '';
      if (!o.w) o.w = o.ft.offsetWidth + 12;
      var lo = o.x - o.w / 2, hi = o.x + o.w / 2, r = 0;
      for (; r < 4; r++) {
        if (rows[r].every(function (p) { return hi < p[0] || lo > p[1]; })) { rows[r].push([lo, hi]); break; }
      }
      if (r === 4 || o.y - 44 - r * 19 < 20) { o.el.style.display = 'none'; return; }
      o.el.style.transform = 'translate(' + o.x.toFixed(1) + 'px,' + o.y.toFixed(1) + 'px)';
      o.el.style.setProperty('--h', (44 + r * 19) + 'px');
    });
  }
  function compassText(b) {
    b = ((b % 360) + 360) % 360;
    var deg = Math.round(b) % 360;
    return deg + '° ' + DIRS[Math.round(b / 22.5) % 16];
  }
  function syncCompass() {
    var b = map.getBearing();
    roseDial.style.transform = 'rotate(' + (-b) + 'deg)';
    if (!vp) return;
    // place each mark across the screen using the camera's real horizontal field of view
    var c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
    var halfH = Math.atan(Math.tan(vp.fov * toR / 2) * w / h);
    marks.forEach(function (m) {
      var d = ((m[0] - vp.bearing + 540) % 360 - 180) * toR, el = m[1];
      if (Math.abs(d) >= halfH * 0.98) { el.style.display = 'none'; return; }
      var x = w / 2 + Math.tan(d) / Math.tan(halfH) * w / 2;
      el.style.display = ''; el.style.left = x + 'px';
    });
    syncSky(w, h); syncFar(w, h);
    var down = 90 - vp.pitch;
    heading.innerHTML = '<b>' + compassText(vp.bearing) + '</b><span>' +
      (down < 0.5 ? 'looking level' : 'looking ' + Math.round(down) + '° down') + ' · ' + Math.round(vp.fov) + '° lens</span>';
  }
  map.on('move', syncCompass);
  map.on('idle', function () { if (vp) { skyCache = {}; syncCompass(); } });
  syncCompass();
  document.getElementById('rose').addEventListener('click', function () {
    stopSpin();
    if (vp) { vp.bearing = 0; vpApply(); syncCompass(); } else map.easeTo({ bearing: 0, duration: 900 });
  });
  setDragMode('spin');

  document.getElementById('views').addEventListener('click', function (e) {
    var v = e.target.closest('[data-view]');
    if (!v) return;
    stopSpin(); leaveSpot(false);
    var o = VIEWS[v.getAttribute('data-view')];
    flyGround({ center: o.center, zoom: o.zoom, pitch: o.pitch, bearing: o.bearing, duration: 3200, essential: true });
  });

  // ---------- ground + exaggeration ----------
  var RELIEF_ONLY = ['wood', 'wet', 'built', 'water', 'waterway', 'park'];
  function setGround(g) {
    var aerial = g === 'aerial';
    map.setLayoutProperty('aerial', 'visibility', aerial ? 'visible' : 'none');
    RELIEF_ONLY.forEach(function (id) {
      var show = !aerial && (id !== 'park' || layerOn('parks'));
      map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
    });
    map.setPaintProperty('hillshade', 'hillshade-exaggeration', aerial ? 0.25 : 0.75);
    map.setPaintProperty('road-minor', 'line-opacity', aerial ? 0.5 : 1);
    map.setPaintProperty('road-major', 'line-opacity', aerial ? 0.6 : 1);
  }
  document.getElementById('ground').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ground]');
    if (!b) return;
    this.querySelectorAll('.btn').forEach(function (x) { x.classList.toggle('on', x === b); });
    setGround(b.getAttribute('data-ground'));
  });
  function setExag(x) {
    exag = x;
    document.querySelectorAll('#exag .btn').forEach(function (b) { b.classList.toggle('on', parseFloat(b.getAttribute('data-x')) === x); });
    map.setTerrain({ source: 'terrain', exaggeration: x });
  }
  document.getElementById('exag').addEventListener('click', function (e) {
    var b = e.target.closest('[data-x]');
    if (!b || vp) return;
    setExag(parseFloat(b.getAttribute('data-x')));
  });

  // ---------- stand on a spot ----------
  // Puts the camera at eye height over the bare ground at any point, at true scale.
  // No trees: the terrain is bare earth, so this is the view with the forest cleared.
  var vp = null, saved = null, picking = false, suppressClick = false, eyeFt = 30;
  var vpbar = document.getElementById('vpbar'), vpWhere = document.getElementById('vpWhere'), pickBtn = document.getElementById('pickSpot');
  function groundAt(lng, lat) {
    // highest terrain within ~15 m, so the eye never ends up inside a slope
    var best = null;
    [[0, 0], [15, 0], [0, 15], [-15, 0], [0, -15]].forEach(function (d) {
      var z = map.queryTerrainElevation({ lng: lng + d[0] / (111320 * Math.cos(lat * toR)), lat: lat + d[1] / 111320 });
      if (z != null && (best == null || z > best)) best = z;
    });
    return best;
  }
  // MapLibre's own camera-from-position helper crashes at these angles (5.24), so place the camera by hand.
  // MapLibre can throw on a far sample whose terrain tile is half loaded; treat that as no data.
  function terrainAt(q) { try { return map.queryTerrainElevation(q); } catch (e) { return null; } }
  function metersAhead(lat, lng, brg, m) { var c = destination(lat, lng, brg, m / 1609.344); return { lng: c[0], lat: c[1] }; }
  function vpApply() {
    // Aim at a point in the air 200 m out along the line of sight. With the aim point's height set by
    // hand (not clamped to the ground) the camera lands exactly at the eye, and because the aim point is
    // close, the ground around the eye is drawn from detailed tiles.
    var A = vp.ground + eyeFt / 3.28084, D = 200, e = (90 - vp.pitch) * toR;
    var c = metersAhead(vp.lat, vp.lng, vp.bearing, D * Math.cos(e));
    var fov = vp.fov * toR;
    var ctc = 0.5 * map.getCanvas().clientHeight / Math.tan(fov / 2);   // camera-to-center distance in pixels
    var zoom = Math.log2(ctc * 40075016.686 * Math.cos(c.lat * toR) / (512 * D));
    map.jumpTo({ center: c, zoom: zoom, pitch: vp.pitch, bearing: vp.bearing, elevation: A - D * Math.sin(e) });
    if (Math.abs(map.getCenterElevation() - (A - D * Math.sin(e))) > 0.5) map.setCenterElevation(A - D * Math.sin(e));
    if (lookPt) lookAt(lookPt);
    vpWhere.innerHTML = 'Standing ' + esc(where(vp.lat, vp.lng)) + ', ground <b>' + fmtFt(vp.ground) + ' ft</b> above sea level, eye <b>' +
      Math.round(eyeFt) + ' ft</b> above that.';
  }
  // the scroll wheel widens or narrows the lens while standing (the camera itself stays put)
  map.getCanvasContainer().addEventListener('wheel', function (e) {
    if (!vp) return;
    e.preventDefault();
    vp.fov = Math.max(20, Math.min(100, vp.fov * Math.exp(e.deltaY * 0.0015)));
    if (map.setVerticalFieldOfView) map.setVerticalFieldOfView(vp.fov);
    vpApply(); syncCompass();
  }, { passive: false });
  // what's under the cursor, measured from the spot
  var lookQueued = false, lookPt = null;
  // Cast the cursor's own line of sight from the eye and march it out until it meets the ground,
  // so pointing at sky says so instead of reporting a stray point.
  function lookAt(pt) {
    lookPt = pt;
    if (lookQueued) return;
    lookQueued = true;
    requestAnimationFrame(function () {
      lookQueued = false;
      if (!vp || !lookPt) return;
      var c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight, t = Math.tan(vp.fov * toR / 2);
      var u = (lookPt.x - w / 2) / (h / 2) * t, v = (lookPt.y - h / 2) / (h / 2) * t, e0 = (90 - vp.pitch) * toR;
      var fwd = Math.cos(e0) - v * Math.sin(e0), up = -Math.sin(e0) - v * Math.cos(e0);
      var brg = vp.bearing + Math.atan2(u, fwd) / toR, slope = up / Math.hypot(fwd, u);
      var A = vp.ground + eyeFt / 3.28084, L = 0, step = 5, hit = null;
      while (L < 85000) {
        L += step; step = Math.min(step * 1.08, 400);
        var q = metersAhead(vp.lat, vp.lng, brg, L), z = terrainAt(q);
        if (z == null) z = 0;
        if (z >= A + slope * L) { hit = { q: q, z: z, L: L }; break; }
      }
      var dirTxt = '<b>' + compassText(brg) + '</b>', ang = Math.atan(slope) / toR;
      var angTxt = Math.abs(ang) < 0.5 ? 'level' : Math.round(Math.abs(ang)) + '° ' + (ang > 0 ? 'up' : 'down');
      if (!hit) { readout.innerHTML = dirTxt + ' &nbsp;·&nbsp; ' + angTxt + ' &nbsp;·&nbsp; open sky'; return; }
      var dm = hit.L / 1609.344;
      readout.innerHTML = dirTxt + ' &nbsp;·&nbsp; ' + angTxt + ' &nbsp;·&nbsp; ' +
        (dm < 0.2 ? Math.round(hit.L * 3.28084).toLocaleString('en-US') + ' ft' : (dm < 10 ? dm.toFixed(1) : Math.round(dm)) + ' mi') +
        ' away &nbsp;·&nbsp; ground <b>' + fmtFt(hit.z) + ' ft</b> up';
    });
  }
  function setHandlers(on) {
    ['scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'].forEach(function (h) {
      if (map[h]) map[h][on ? 'enable' : 'disable']();
    });
  }
  function setPicking(on) {
    picking = on; pickBtn.classList.toggle('on', on); mapEl.classList.toggle('picking', on);
    if (on) readout.innerHTML = 'Click the spot to stand on';
  }
  function refineGround(n) {
    // the first read uses whatever terrain tiles were loaded; re-read once the close-up tiles arrive
    if (n > 3) return;
    map.once('idle', function () {
      if (!vp) return;
      var g = groundAt(vp.lng, vp.lat);
      if (g != null && Math.abs(g - vp.ground) > 0.5) { vp.ground = g; vpApply(); refineGround(n + 1); }
    });
  }
  function standAt(lng, lat) {
    stopSpin(); popup.remove(); setPicking(false);
    if (!vp) {
      saved = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), elevation: map.getCenterElevation(), exag: exag };
      setExag(1);
      map.setMaxBounds(null); map.setMaxPitch(90); map.setMaxZoom(24); map.setPadding({ left: 0, top: 0, right: 0, bottom: 0 });
      map.dragPan.disable(); setHandlers(false);
      if (map.setCenterClampedToGround) map.setCenterClampedToGround(false);
      ['osm-poi', 'peak-dot', 'places'].forEach(function (id) { if (map.getLayer(id)) map.setPaintProperty(id, 'circle-pitch-scale', 'viewport'); });
      map.setLayoutProperty('mask', 'visibility', 'none');
      ['far-spoke', 'far-label'].forEach(function (id) { map.setLayoutProperty(id, 'visibility', 'none'); });
      map.setLayoutProperty('buildings', 'visibility', 'none');   // placeholder heights would wall off the view
      document.body.classList.add('standing');
    }
    var g = groundAt(lng, lat);
    vp = vp ? Object.assign(vp, { lng: lng, lat: lat, ground: g == null ? 0 : g })
            : { lng: lng, lat: lat, ground: g == null ? 0 : g, bearing: (map.getBearing() + 360) % 360, pitch: 89.3, fov: 70 };
    if (map.setVerticalFieldOfView) map.setVerticalFieldOfView(vp.fov);
    vpbar.hidden = false;
    readout.innerHTML = 'Point at anything for its bearing and distance';
    vpApply(); syncCompass();
    refineGround(0);
    if (window.matchMedia('(max-width: 700px)').matches) setCollapsed(true);
  }
  function leaveSpot(restoreView) {
    if (!vp) return;
    vp = null; lookPt = null; vpbar.hidden = true; document.body.classList.remove('standing');
    if (window.matchMedia('(min-width: 701px)').matches) map.setPadding({ left: 350, top: 0, right: 0, bottom: 0 });
    if (map.setVerticalFieldOfView) map.setVerticalFieldOfView(36.87);
    setHandlers(true); if (dragMode === 'move') map.dragPan.enable();
    if (map.setCenterClampedToGround) map.setCenterClampedToGround(true);
    ['osm-poi', 'peak-dot', 'places'].forEach(function (id) { if (map.getLayer(id)) map.setPaintProperty(id, 'circle-pitch-scale', 'map'); });
    setExag(saved.exag);
    map.setLayoutProperty('mask', 'visibility', layerOn('rings') ? 'visible' : 'none');
    ['far-spoke', 'far-label'].forEach(function (id) { map.setLayoutProperty(id, 'visibility', layerOn('far') ? 'visible' : 'none'); });
    map.setLayoutProperty('buildings', 'visibility', layerOn('buildings') ? 'visible' : 'none');
    map.setMaxPitch(82); map.setMaxZoom(18);
    if (restoreView) map.jumpTo({ center: saved.center, zoom: saved.zoom, pitch: saved.pitch, bearing: saved.bearing });
    map.setMaxBounds([sW, nE]);
    readout.textContent = 'Move over the map for elevation';
  }
  document.getElementById('standHouse').addEventListener('click', function () { standAt(HOME.lon, HOME.lat); });
  pickBtn.addEventListener('click', function () { setPicking(!picking); });
  document.getElementById('vpLeave').addEventListener('click', function () { leaveSpot(true); });
  document.getElementById('vpEye').addEventListener('click', function (e) {
    var b = e.target.closest('[data-eye]');
    if (!b || !vp) return;
    eyeFt = +b.getAttribute('data-eye');
    this.querySelectorAll('.btn').forEach(function (x) { x.classList.toggle('on', x === b); });
    vpApply();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.stand');
    if (b) standAt(+b.getAttribute('data-lng'), +b.getAttribute('data-lat'));
  });

  // ---------- layer toggles ----------
  var LAYERS = [
    { k: 'lidar', label: 'LiDAR relief, 1-meter (zoom in; slow to load)', ids: ['lidar'], color: '#d9d9d4', on: false },
    { k: 'buildings', label: 'Buildings (zoom in)', ids: ['buildings'], color: '#e4e1d6', on: true },
    { k: 'contours', label: 'Contour lines', ids: ['contour-minor', 'contour-index', 'contour-label'], color: '#ffffff', on: true },
    { k: 'trails', label: 'Trails and paths', ids: ['trail'], color: '#ff9f2e', on: true },
    { k: 'peaks', label: 'Named peaks', ids: ['peak-dot', 'peak-label'], color: '#f2f3ef', on: true },
    { k: 'parks', label: 'Parks and preserves', ids: ['park', 'park-line'], color: '#3fd68f', on: true },
    { k: 'roads', label: 'Roads and rail', ids: ['road-minor', 'road-major', 'rail', 'road-name'], color: '#a9ada5', on: true },
    { k: 'rings', label: 'Mile rings', ids: ['rings', 'ring-labels', 'mask'], color: '#f2f3ef', on: true },
    { k: 'far', label: 'Pointers to towns past the edge', ids: ['far-spoke', 'far-label'], color: '#e9d8a6', on: true },
    { k: 'poi', label: 'Other OpenStreetMap places (zoom in)', ids: ['osm-poi', 'osm-poi-label'], color: '#a2a8a1', on: true }
  ];
  function layerOn(k) { return LAYERS.some(function (L) { return L.k === k && L.on; }); }
  var layersEl = document.getElementById('layers');
  LAYERS.forEach(function (L) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tog' + (L.on ? ' on' : '');
    b.innerHTML = '<span class="sw" style="background:' + L.color + ';border-color:' + L.color + '"></span><span class="ll">' + esc(L.label) + '</span>';
    b.addEventListener('click', function () {
      L.on = !L.on; b.classList.toggle('on', L.on);
      L.ids.forEach(function (id) {
        var aerialOn = map.getLayoutProperty('aerial', 'visibility') === 'visible';
        var show = L.on && !(id === 'park' && aerialOn);
        map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
      });
    });
    layersEl.appendChild(b);
  });

  // ---------- category toggles ----------
  var visible = {};
  Object.keys(CATS).forEach(function (k) { visible[k] = !!counts[k]; });
  function applyCats() {
    var keep = Object.keys(visible).filter(function (k) { return visible[k]; });
    var f = ['all', ['in', ['get', 'cat'], ['literal', keep]], ['<=', ['get', 'mi'], RADIUS_MI]];
    map.setFilter('places', f); map.setFilter('places-label', f);
  }
  var catsEl = document.getElementById('cats');
  Object.keys(CATS).forEach(function (k) {
    if (!counts[k]) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tog on'; b.setAttribute('data-cat', k);
    b.innerHTML = '<span class="sw" style="background:' + CATS[k].color + ';border-color:' + CATS[k].color + '"></span><span class="ll">' +
      esc(CATS[k].label) + '</span><span class="lc">' + counts[k] + '</span>';
    b.addEventListener('click', function () {
      visible[k] = !visible[k]; b.classList.toggle('on', visible[k]); applyCats(); syncAll();
    });
    catsEl.appendChild(b);
  });
  var allBtn = document.getElementById('allCats');
  function syncAll() {
    var anyOn = Object.keys(visible).some(function (k) { return visible[k]; });
    allBtn.textContent = anyOn ? 'Hide all' : 'Show all';
  }
  allBtn.addEventListener('click', function () {
    var anyOn = Object.keys(visible).some(function (k) { return visible[k]; });
    Object.keys(visible).forEach(function (k) { visible[k] = !anyOn && !!counts[k]; });
    catsEl.querySelectorAll('.tog').forEach(function (b) { b.classList.toggle('on', visible[b.getAttribute('data-cat')]); });
    applyCats(); syncAll();
  });

  // ---------- radius ----------
  // High points checked against the zoom-12 terrain tiles (Nov. 2026); Slide Mountain's published height is 4,180 ft.
  var RADIUS_TEXT = {
    5:  { word: 'Five', find: 'Within 5 miles the land runs from the Hudson at sea level to about 1,530 feet on the shoulder of Schunemunk Mountain, at the circle\u2019s west-southwest edge.' },
    10: { word: 'Ten', find: 'Within 10 miles the land runs from the Hudson at sea level to about 1,670 feet on Schunemunk Mountain, six miles to the west-southwest.' },
    20: { word: 'Twenty', find: 'Within 20 miles the land runs from the Hudson at sea level to about 1,670 feet on Schunemunk Mountain, six miles to the west-southwest.' },
    50: { word: 'Fifty', find: 'Within 50 miles the land runs from sea level on the Hudson and Long Island Sound to about 4,180 feet on Slide Mountain, the highest of the Catskills, 44 miles to the north-northwest.' }
  };
  var radiusEl = document.getElementById('radius');
  function setRadius(R) {
    RADIUS_MI = R; INSIDE = insideFor(R);
    map.getSource('rings').setData(ringsFor(R));
    map.getSource('ringLabels').setData(ringLabelsFor(R));
    map.getSource('cardinals').setData(cardinalsFor(R));
    map.getSource('mask').setData(maskFor(R));
    map.getSource('far').setData(farFor(R));
    ['peak-dot', 'peak-label', 'place-small', 'place-town'].forEach(function (id) {
      var f = map.getFilter(id); f[f.length - 1] = INSIDE; map.setFilter(id, f);
    });
    countPlaces(); applyCats();
    catsEl.querySelectorAll('.tog').forEach(function (b) { b.querySelector('.lc').textContent = counts[b.getAttribute('data-cat')] || 0; });
    setBounds(R); if (!vp) map.setMaxBounds([sW, nE]);
    VIEWS.all.zoom = 9.05 - Math.log2(R / 20); VIEWS.all.center = [HOME.lon, HOME.lat - 0.002 * R];
    var T = RADIUS_TEXT[R], n = places.filter(function (x) { return x.mi <= R; }).length;
    document.getElementById('h1').textContent = T.word + ' miles around the house';
    document.title = T.word + ' miles around the house, in 3D \u2014 The Cornwall-on-Hudson Guide';
    document.getElementById('finding').textContent = 'The house sits at about 800 feet on the flank of Storm King. ' + T.find;
    document.getElementById('allView').textContent = 'All ' + R + ' miles';
    document.getElementById('lede').textContent = document.getElementById('lede').textContent.replace(/The guide\u2019s \d+ places/, 'The guide\u2019s ' + n + ' places');
    radiusEl.querySelectorAll('[data-r]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-r') === R); });
  }
  radiusEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-r]');
    if (b) setRadius(+b.getAttribute('data-r'));
  });
  map.on('load', function () { setRadius(RADIUS_MI); });

  // ---------- search ----------
  var q = document.getElementById('q'), results = document.getElementById('results');
  q.addEventListener('input', function () {
    var s = q.value.trim().toLowerCase();
    results.innerHTML = '';
    if (s.length < 2) return;
    places.map(function (x, i) { return { x: x, i: i }; })
      .filter(function (o) { return (o.x.p.name + ' ' + (o.x.p.town || '') + ' ' + (o.x.p.kind || '')).toLowerCase().indexOf(s) >= 0; })
      .slice(0, 8)
      .forEach(function (o) {
        var li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = esc(o.x.p.name) + '<br><small>' + esc(CATS[o.x.cat].label) + ' · ' + esc(where(o.x.p.lat, o.x.p.lon)) + '</small>';
        b.addEventListener('click', function () {
          stopSpin(); leaveSpot(false);
          if (o.x.mi > RADIUS_MI) setRadius([5, 10, 20, 50].filter(function (r) { return r >= o.x.mi; })[0] || 50);
          if (!visible[o.x.cat]) { visible[o.x.cat] = true; catsEl.querySelector('[data-cat="' + o.x.cat + '"]').classList.add('on'); applyCats(); syncAll(); }
          flyGround({ center: [o.x.p.lon, o.x.p.lat], zoom: 15, pitch: 60, duration: 2600, essential: true });
          map.once('moveend', function () { placePopup(o.i); });
          if (window.matchMedia('(max-width: 700px)').matches) setCollapsed(true);
        });
        li.appendChild(b); results.appendChild(li);
      });
    if (!results.children.length) results.innerHTML = '<li><small style="color:var(--fg2)">No match among the guide’s places.</small></li>';
  });

  // ---------- mobile panel ----------
  var panel = document.getElementById('panel'), pt = document.getElementById('panelToggle');
  function setCollapsed(c) { panel.classList.toggle('collapsed', c); pt.textContent = c ? 'More' : 'Less'; if (c) panel.scrollTop = 0; }
  pt.addEventListener('click', function () { setCollapsed(!panel.classList.contains('collapsed')); });
})();
