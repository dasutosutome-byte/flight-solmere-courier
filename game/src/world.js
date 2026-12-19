// Solmere archipelago: island heightfield, routes, palettes, scenery placement.
// World units are metres. x east, z north, y up. Heading 0 = north, clockwise.

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Each island is a cluster of gaussian peaks; `flat` islands host the runway plateau.
export const ISLANDS = [
  { x: 0, z: 0, r: 1500, h: 210, peaks: [[0, 0, 1], [-520, 380, 0.62], [480, -420, 0.55]] },
  { x: -2600, z: 2400, r: 1200, h: 330, peaks: [[0, 0, 1], [420, 300, 0.7]] },
  { x: 2400, z: 3000, r: 1350, h: 280, peaks: [[0, 0, 1], [-460, -260, 0.66], [380, 420, 0.5]] },
  { x: -800, z: 5400, r: 1600, h: 420, peaks: [[0, 0, 1], [700, 200, 0.72], [-650, 500, 0.6]] },
  { x: 3200, z: 6200, r: 1100, h: 240, peaks: [[0, 0, 1], [-380, 380, 0.58]] },
  { x: -3400, z: 7600, r: 1450, h: 380, peaks: [[0, 0, 1], [560, -300, 0.64]] },
  { x: 600, z: 9200, r: 1700, h: 300, peaks: [[0, 0, 1], [-720, -200, 0.6], [640, 460, 0.55]], flat: true },
  { x: 4200, z: -1800, r: 1000, h: 190, peaks: [[0, 0, 1]] },
  { x: -4400, z: -600, r: 1150, h: 260, peaks: [[0, 0, 1], [400, 420, 0.6]] },
  { x: 1400, z: -3200, r: 900, h: 150, peaks: [[0, 0, 1]] },
  { x: -1800, z: 11200, r: 1300, h: 350, peaks: [[0, 0, 1], [500, 300, 0.66]] },
  { x: 3800, z: 10400, r: 1200, h: 270, peaks: [[0, 0, 1], [-420, -380, 0.6]] },
];

export function terrainHeight(x, z) {
  let h = -26; // seabed
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    if (dx * dx + dz * dz > (isl.r * 2.1) ** 2) continue;
    for (const [px, pz, s] of isl.peaks) {
      const d2 = (dx - px) ** 2 + (dz - pz) ** 2;
      const sigma = isl.r * 0.52 * (0.55 + s * 0.45);
      h += isl.h * s * Math.exp(-d2 / (2 * sigma * sigma));
    }
    if (isl.flat) {
      // Carve a gentle plateau for the home runway on the big northern island.
      const d = Math.hypot(x - RUNWAY.x, z - RUNWAY.z);
      const t = Math.min(1, Math.max(0, (d - 420) / 700));
      h = h * t + RUNWAY.y * (1 - t);
    }
  }
  // Fine detail so slopes are not perfectly smooth.
  const runwayDist = Math.hypot(x - RUNWAY.x, z - RUNWAY.z);
  const detailScale = Math.min(1, Math.max(0, (runwayDist - 480) / 520));
  h += (Math.sin(x * 0.004 + z * 0.0031) * 3.6 + Math.sin(x * 0.011 - z * 0.007) * 1.8) * detailScale;
  return h;
}

// Home runway: strip running north on the plateau island.
export const RUNWAY = { x: 600, z: 9200, y: 64, heading: 0, length: 980, width: 64 };
export const LIGHTHOUSE = { x: -1180, z: 1180 };

export const PALETTES = {
  dawn: {
    skyTop: '#2e4a7a', skyMid: '#7fa8c9', skyLow: '#f7c489', horizon: '#ffd9a0',
    sun: '#fff3c4', sunGlow: 'rgba(255,196,110,0.55)', sunAz: 0.65, sunEl: 0.16,
    seaDeep: '#14486e', seaShallow: '#2e7fa3', glitter: 'rgba(255,214,150,',
    sand: '#ecd9a8', grassLow: '#6cab54', grassHigh: '#2f6b3e', rock: '#8a7a68',
    snow: '#f4f7fb', fog: 'rgba(247,205,160,', cloud: 'rgba(255,240,224,', cloudShade: 'rgba(190,170,190,',
    ring: '#ff9a2e', ringNext: '#ffc23d', ambient: 1,
  },
  sunset: {
    skyTop: '#3a2a63', skyMid: '#a04a72', skyLow: '#f27d4d', horizon: '#ffb36b',
    sun: '#ffe6b0', sunGlow: 'rgba(255,140,70,0.6)', sunAz: -0.8, sunEl: 0.09,
    seaDeep: '#1d2f5e', seaShallow: '#7a4a72', glitter: 'rgba(255,170,100,',
    sand: '#e8c39a', grassLow: '#59854e', grassHigh: '#2c5236', rock: '#7d6258',
    snow: '#ffe9dd', fog: 'rgba(242,150,110,', cloud: 'rgba(255,205,180,', cloudShade: 'rgba(140,90,130,',
    ring: '#ffb84d', ringNext: '#ffd24d', ambient: 0.92,
  },
  storm: {
    skyTop: '#1c2733', skyMid: '#3d5266', skyLow: '#7d8b96', horizon: '#a8b2ae',
    sun: '#e8e4d2', sunGlow: 'rgba(220,225,210,0.35)', sunAz: 0.4, sunEl: 0.3,
    seaDeep: '#0e2c3e', seaShallow: '#2a5a6e', glitter: 'rgba(210,225,220,',
    sand: '#c9b48f', grassLow: '#477550', grassHigh: '#274a34', rock: '#646a6e',
    snow: '#e6edf2', fog: 'rgba(140,155,160,', cloud: 'rgba(200,210,215,', cloudShade: 'rgba(90,105,120,',
    ring: '#4dd8f0', ringNext: '#8ef2ff', ambient: 0.8,
  },
};

// Routes: ordered sky-rings (x, z, altitude) then home to the runway.
export const ROUTES = [
  {
    id: 'dawn', name: 'Dawn Isles Run', palette: 'dawn', wind: 1.5,
    blurb: '8 rings over the waking archipelago. Gentle air, golden light.',
    rings: [
      [150, 1500, 330], [-900, 2900, 420], [700, 4200, 380], [-300, 5600, 520],
      [1500, 6600, 460], [300, 7600, 400], [-700, 8400, 330], [600, 8550, 260],
    ],
  },
  {
    id: 'sunset', name: 'Sunset Canyon Tour', palette: 'sunset', wind: 3,
    blurb: '10 rings threading the high islands as the sun goes down.',
    rings: [
      [-700, 1600, 400], [-2100, 3000, 560], [-400, 4300, 470], [1600, 5200, 620],
      [3000, 6400, 520], [900, 7100, 660], [-1600, 7800, 580], [-2800, 8600, 500],
      [-900, 9000, 380], [600, 8450, 280],
    ],
  },
  {
    id: 'storm', name: 'Storm Dusk Delivery', palette: 'storm', wind: 7,
    blurb: '12 rings in gusting dusk air. The mail must get through.',
    rings: [
      [900, 1400, 360], [2300, 2800, 520], [600, 3900, 430], [-1500, 5000, 600],
      [-600, 6300, 500], [1400, 7000, 640], [3200, 7900, 540], [1200, 8600, 620],
      [-1200, 8300, 520], [-2600, 9200, 600], [-600, 9600, 420], [600, 8500, 300],
    ],
  },
];
export const RING_RADIUS = 95;

// Deterministic scenery: pines on green slopes, clouds, birds, village lights.
export function buildScenery() {
  const rnd = mulberry(20261219);
  const trees = [], clouds = [], houses = [];
  for (const isl of ISLANDS) {
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * isl.r * 1.15;
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const h = terrainHeight(x, z);
      if (h > 14 && h < isl.h * 0.72) trees.push({ x, z, y: h, s: 0.7 + rnd() * 0.9, tint: rnd() });
    }
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, d = isl.r * (0.55 + rnd() * 0.4);
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const h = terrainHeight(x, z);
      if (h > 6 && h < 90) houses.push({ x, z, y: h, rot: rnd() * Math.PI, hue: rnd() });
    }
  }
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 16000, z: rnd() * 14000 - 3000,
      y: 800 + rnd() * 560, s: 200 + rnd() * 380, puff: 4 + (rnd() * 4 | 0), seed: rnd() * 10,
    });
  }
  return { trees, clouds, houses };
}
