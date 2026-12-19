// Solmere Courier — a dawn archipelago flight game.
// Pilot a little propeller courier plane through glowing sky-rings over island
// terrain, then land on the home runway. Keyboard + mouse, chase/cockpit
// cameras, three routes (dawn, sunset, storm dusk), generated sound, no network.
import { ROUTES, PALETTES, RUNWAY, RING_RADIUS, terrainHeight, buildScenery } from './world.js';
import { Renderer } from './render.js';
import { drawHud, drawTitle, drawHelp, drawPause, drawResults } from './hud.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new FlightAudio();
const renderer = new Renderer(ctx, buildScenery());
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  screen: 'title', // title | fly | pause | results
  showHelp: false,
  routes: ROUTES,
  selectedRoute: 0,
  route: ROUTES[0],
  palette: PALETTES.dawn,
  rings: [],
  ringIndex: 0,
  plane: freshPlane(),
  speedKt: 0,
  vspeed: 0,
  stalling: false,
  gust: 0,
  camera: 'chase',
  elapsed: 0,
  score: 0,
  particles: [],
  message: '',
  messageUntil: -1,
  result: null,
  best: loadBest(),
  routeCards: [],
  frozen: false,
};

function freshPlane() {
  return { x: 0, y: 340, z: -900, heading: 0.12, pitch: 0.02, roll: 0, throttle: 0.72, speed: 52 };
}
function loadBest() {
  try { return JSON.parse(localStorage.getItem('solmere-best') || '{}'); } catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('solmere-best', JSON.stringify(state.best)); } catch { /* private mode */ }
}

function setupRoute(index) {
  state.selectedRoute = index;
  state.route = ROUTES[index];
  state.palette = PALETTES[state.route.palette];
  let prev = { x: 0, z: -900 };
  state.rings = state.route.rings.map(([x, z, y]) => {
    const dir = Math.atan2(x - prev.x, z - prev.z);
    prev = { x, z };
    return { x, z, y, dir };
  });
}

function startFlight(index = state.selectedRoute) {
  setupRoute(index);
  state.plane = freshPlane();
  state.ringIndex = 0;
  state.elapsed = 0;
  state.score = 0;
  state.particles = [];
  state.result = null;
  state.screen = 'fly';
  state.showHelp = false;
  say(`Takeoff! ${state.route.name} — ${state.rings.length} rings, then land at home.`);
  message(`✈ ${state.route.name} — ring 1 ahead!`, 3.2);
}

function message(text, seconds = 2.4) {
  state.message = text;
  state.messageUntil = performance.now() / 1000 + seconds;
}
function say(text) { statusEl.textContent = text; }

// ---------------- Input ----------------
const keys = new Set();
const mouse = { x: 0, y: 0, active: false, lastMove: -9 };
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  audio.ensure();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  if (state.screen === 'title') {
    if (k === '1' || k === '2' || k === '3') setupRoute(Number(k) - 1);
    else if (k === 'enter') startFlight();
    else if (k === 'h') state.showHelp = !state.showHelp;
    return;
  }
  if (k === 'h') { state.showHelp = !state.showHelp; return; }
  if (state.showHelp) return;
  if (k === 'c' && state.screen === 'fly') {
    state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    message(state.camera === 'cockpit' ? '🛩 Cockpit view' : '🛩 Chase view', 1.4);
  }
  if (k === 'm') message(audio.toggleMute() ? '🔇 Muted' : '🔊 Sound on', 1.4);
  if ((k === 'p' || k === 'escape') && (state.screen === 'fly' || state.screen === 'pause')) {
    state.screen = state.screen === 'fly' ? 'pause' : 'fly';
  }
  if (k === 'r' && state.screen !== 'title') startFlight();
  if (k === 'q' && (state.screen === 'pause' || state.screen === 'results')) toTitle();
  if (k === 'enter' && state.screen === 'results') startFlight();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / innerWidth - 0.5) * 2;
  mouse.y = (e.clientY / innerHeight - 0.5) * 2;
  mouse.active = true;
  mouse.lastMove = performance.now() / 1000;
});
canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  if (state.screen === 'title' && !state.showHelp) {
    const card = state.routeCards.find(c =>
      e.clientX >= c.x && e.clientX <= c.x + c.w && e.clientY >= c.y && e.clientY <= c.y + c.h);
    if (card) startFlight(card.i);
  } else if (state.screen === 'results') startFlight();
});

function toTitle() {
  state.screen = 'title';
  state.result = null;
  setupRoute(state.selectedRoute);
  state.plane = freshPlane();
  state.ringIndex = 0;
  state.particles = [];
}

// ---------------- Flight model ----------------
function step(dt, time) {
  const p = state.plane;
  if (state.screen === 'title') {
    // Attract mode: a lazy circuit over the home islands.
    const a = time * 0.045;
    p.x = Math.cos(a) * 2100; p.z = 2600 + Math.sin(a) * 2100;
    p.y = 430 + Math.sin(time * 0.23) * 46;
    p.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI / 2 + Math.PI;
    p.heading = Math.atan2(Math.cos(a + 0.1) * 2100 - p.x, (2600 + Math.sin(a + 0.1) * 2100) - p.z);
    p.roll = lerp(p.roll, 0.42, dt * 2);
    p.pitch = Math.cos(time * 0.23) * 0.05;
    p.throttle = 0.68; p.speed = 54;
    state.speedKt = p.speed * 1.944;
    emitExhaust(dt, time);
    updateParticles(dt);
    return;
  }
  if (state.screen !== 'fly' || state.showHelp || state.frozen) { updateParticles(dt); return; }

  state.elapsed += dt;
  const rollIn = (keys.has('arrowleft') || keys.has('a') ? -1 : 0) + (keys.has('arrowright') || keys.has('d') ? 1 : 0);
  const pitchIn = (keys.has('arrowup') || keys.has('w') ? 1 : 0) + (keys.has('arrowdown') || keys.has('s') ? -1 : 0);
  const mouseFresh = mouse.active && time - mouse.lastMove < 4 && rollIn === 0 && pitchIn === 0;

  let targetRoll = rollIn * 1.02;
  let targetPitch = pitchIn * 0.42;
  if (mouseFresh) {
    targetRoll = clamp(mouse.x, -1, 1) * 1.0;
    targetPitch = clamp(-mouse.y, -1, 1) * 0.4;
  }
  // Wind gusts wobble the wings, hardest on the storm route.
  state.gust = Math.max(0, Math.sin(time * 0.9) * Math.sin(time * 0.37 + 2)) * (state.route.wind / 7);
  targetRoll += Math.sin(time * 2.7) * 0.09 * state.route.wind / 3;
  p.roll = lerp(p.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
  p.pitch = lerp(p.pitch, targetPitch + (state.stalling ? -0.34 : 0), 1 - Math.exp(-dt * 2.6));

  if (keys.has('shift') || keys.has('+') || keys.has('=')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('control') || keys.has('-') || keys.has('_')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  const boost = keys.has(' ') ? 1 : 0;

  // Airspeed: engine pulls toward a throttle speed, gravity trades in dives/climbs.
  const cruise = 16 + p.throttle * 58 + boost * 17;
  p.speed += ((cruise - p.speed) * 0.32 - Math.sin(p.pitch) * 21) * dt;
  p.speed = clamp(p.speed, 6, 118);
  state.speedKt = p.speed * 1.944;
  state.stalling = p.speed < 25 && p.pitch > -0.12;
  if (state.stalling && Math.random() < dt * 2.2) audio.warn();

  // Coordinated turn from bank; gusts shove the plane sideways.
  p.heading += Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81 / Math.max(p.speed, 20) * dt;
  const horiz = Math.cos(p.pitch) * p.speed;
  p.x += Math.sin(p.heading) * horiz * dt + Math.cos(time * 0.5) * state.route.wind * state.gust * dt * 2.2;
  p.z += Math.cos(p.heading) * horiz * dt;
  state.vspeed = Math.sin(p.pitch) * p.speed - (state.stalling ? 9 : 0) + Math.sin(time * 1.7) * state.gust * 3.2;
  p.y += state.vspeed * dt;
  p.y = Math.min(p.y, 1900);
  // Soft world edge: nudge back toward the archipelago.
  const edge = Math.hypot(p.x, p.z - 5200);
  if (edge > 9800) message('🧭 Turn back — the mail route ends here!', 1.6);

  checkRing(time);
  checkGround(time);
  emitExhaust(dt, time);
  // Sea spray when skimming the water.
  if (p.y < 26 && terrainHeight(p.x, p.z) < 0 && Math.random() < dt * 26) {
    spawn(p.x, 2, p.z, 'rgba(230,245,255,0.9)', 3.4, 1.1, 0, 9, 0);
  }
  updateParticles(dt);
  audio.update(p.throttle + boost * 0.25, state.speedKt, true);
}

function checkRing(time) {
  const p = state.plane;
  if (state.ringIndex >= state.rings.length) return;
  const ring = state.rings[state.ringIndex];
  const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
  const aligned = Math.cos(p.heading - ring.dir) > 0.25;
  if (d < RING_RADIUS * 0.94 && aligned) {
    const perfect = d < 34;
    const gained = 1000 + Math.round((1 - d / RING_RADIUS) * 600) + (perfect ? 500 : 0);
    state.score += gained;
    state.ringIndex++;
    audio.chime(perfect);
    burst(ring.x, ring.y, ring.z, perfect ? '#ffe9a8' : '#ffb84d');
    if (state.ringIndex >= state.rings.length) {
      message('🎉 All rings! Now land on the home runway ▼', 3.6);
      say('All rings threaded. Land on the runway.');
    } else {
      message(perfect ? `✨ PERFECT ring! +${gained}` : `◎ Ring ${state.ringIndex} threaded! +${gained}`, 2.2);
      say(`Ring ${state.ringIndex} of ${state.rings.length} threaded.`);
    }
  }
}

function checkGround(time) {
  const p = state.plane;
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  if (p.y > ground + 3.2) return;
  const onRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.width * 0.72 &&
    Math.abs(p.z - RUNWAY.z) < RUNWAY.length / 2;
  const rel = Math.atan2(Math.sin(p.heading - RUNWAY.heading), Math.cos(p.heading - RUNWAY.heading));
  const aligned = Math.abs(rel) < 0.38 || Math.abs(Math.abs(rel) - Math.PI) < 0.38;
  const gentle = state.vspeed > -6.5 && p.speed < 50 && Math.abs(p.roll) < 0.38;
  p.y = ground + 3.2;
  if (onRunway && aligned && gentle) {
    const centre = 1 - Math.abs(p.x - RUNWAY.x) / (RUNWAY.width * 0.72);
    const softness = clamp(1 + state.vspeed / 6.5, 0, 1);
    const landingScore = Math.round(1200 * centre + 1400 * softness + (p.speed < 34 ? 600 : 0));
    state.score += landingScore + Math.max(0, 2400 - Math.round(state.elapsed) * 6);
    audio.thump(state.vspeed < -4);
    audio.fanfare();
    burst(p.x, p.y + 6, p.z, '#b8f0c8');
    finish(true, state.vspeed > -2.2 ? 'Feather-soft 🌸' : state.vspeed > -4.2 ? 'Firm but fine' : 'Bounced her in!');
  } else if (onRunway && !gentle) {
    audio.thump(true);
    finish(false, 'Too fast / too steep on the runway');
  } else if (ground <= 0.5) {
    audio.thump(true);
    finish(false, 'Ditched in the Solmere sea 🌊');
  } else {
    audio.thump(true);
    finish(false, 'Came down on the hillside ⛰');
  }
}

function finish(landed, touchdown) {
  const total = state.rings.length;
  const ringsDone = state.ringIndex;
  let grade = 'C';
  if (landed && ringsDone === total) grade = state.score > 12500 ? 'S' : state.score > 9800 ? 'A' : 'B';
  else if (landed) grade = 'B';
  else if (ringsDone >= total * 0.6) grade = 'C';
  else grade = 'D';
  const allRings = ringsDone === total;
  state.result = {
    title: landed ? (allRings ? '📬 Delivery complete!' : '🛬 Down safe') : '💥 Rough arrival',
    subtitle: landed
      ? (allRings ? 'Every ring threaded and the mail is home dry.' : 'Safe on the strip — but rings were left unthreaded.')
      : 'The mail is soggy, but the pilot walks away. Fly her again!',
    grade, rings: ringsDone, totalRings: total,
    time: state.elapsed, touchdown, score: state.score, newBest: false,
  };
  if (landed && allRings) {
    const prev = state.best[state.route.id];
    if (!prev || state.score > prev.score) {
      state.best[state.route.id] = { time: Math.round(state.elapsed), score: state.score, grade };
      state.result.newBest = true;
      saveBest();
    }
  }
  state.screen = 'results';
  say(`${state.result.title} Grade ${grade}, score ${state.score}.`);
}

// ---------------- Particles ----------------
function spawn(x, y, z, color, size, life, vx, vy, vz) {
  if (state.particles.length > 420) return;
  state.particles.push({ x, y, z, color, size, life, maxLife: life, vx, vy, vz });
}
function burst(x, y, z, color) {
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, sp = 12 + Math.random() * 30;
    spawn(x, y, z, i % 3 ? color : '#ffffff', 1.6 + Math.random() * 2.2, 1.1 + Math.random() * 0.7,
      Math.cos(a) * sp, Math.sin(a) * sp * 0.7, (Math.random() - 0.5) * 22);
  }
}
let exhaustAcc = 0;
function emitExhaust(dt, time) {
  const p = state.plane;
  exhaustAcc += dt * (10 + p.throttle * 26);
  while (exhaustAcc > 1) {
    exhaustAcc -= 1;
    const bx = p.x - Math.sin(p.heading) * 9, bz = p.z - Math.cos(p.heading) * 9;
    spawn(bx + (Math.random() - 0.5) * 2, p.y - 1, bz + (Math.random() - 0.5) * 2,
      'rgba(240,238,232,0.55)', 1.5, 0.9, -Math.sin(p.heading) * 7, 2.4, -Math.cos(p.heading) * 7);
  }
  // Wingtip vapour in hard banks.
  if (Math.abs(p.roll) > 0.72 && Math.random() < dt * 30) {
    const side = Math.sign(p.roll);
    spawn(p.x + Math.cos(p.heading) * side * 15, p.y + 2, p.z - Math.sin(p.heading) * side * 15,
      'rgba(255,255,255,0.8)', 1.7, 0.8, 0, 0.6, 0);
  }
}
function updateParticles(dt) {
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 4.5 * dt;
    pt.size += dt * 2.4;
  }
  state.particles = state.particles.filter(pt => pt.life > 0);
}

// ---------------- Screenshot scenes ----------------
// ?shot=cover|cockpit|sunset|storm freezes a composed moment of the real game
// (same renderer, HUD and flight state) for the entry screenshots.
function setupShot(name) {
  const scenes = {
    cover:   { route: 0, ring: 0, camera: 'chase',   pos: [-120, 345, 760],  heading: 0.35, pitch: 0.03, roll: 0.3, throttle: 0.78, speed: 58, elapsed: 24, score: 0 },
    cockpit: { route: 0, ring: 8, camera: 'cockpit', pos: [600, 188, 8280],  heading: 0.01, pitch: -0.085, roll: 0.04, throttle: 0.38, speed: 36, elapsed: 214, score: 11240 },
    sunset:  { route: 1, ring: 3, camera: 'chase',   pos: [1020, 575, 4620], heading: 0.785, pitch: 0.05, roll: 0.55, throttle: 0.84, speed: 63, elapsed: 132, score: 5310 },
    storm:   { route: 2, ring: 5, camera: 'chase',   pos: [830, 600, 6430],  heading: 0.785, pitch: 0.02, roll: -0.42, throttle: 0.9, speed: 66, elapsed: 168, score: 7840 },
  };
  const s = scenes[name] || scenes.cover;
  setupRoute(s.route);
  state.screen = 'fly';
  state.frozen = true;
  state.camera = s.camera;
  state.ringIndex = Math.min(s.ring, state.rings.length);
  state.elapsed = s.elapsed;
  state.score = s.score;
  Object.assign(state.plane, {
    x: s.pos[0], y: s.pos[1], z: s.pos[2],
    heading: s.heading, pitch: s.pitch, roll: s.roll,
    throttle: s.throttle, speed: s.speed,
  });
  state.speedKt = s.speed * 1.944;
  state.vspeed = Math.sin(s.pitch) * s.speed;
  // A short exhaust trail so the frozen frame still breathes.
  for (let i = 1; i <= 14; i++) {
    spawn(s.pos[0] - Math.sin(s.heading) * i * 7, s.pos[1] - 1 + i * 0.35,
      s.pos[2] - Math.cos(s.heading) * i * 7, 'rgba(240,238,232,0.5)', 1.4 + i * 0.16, 2, 0, 0, 0);
  }
  message('', 0);
  state.messageUntil = -1;
}

// ---------------- Main loop ----------------
let W = 0, H = 0;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

setupRoute(0);
if (shot) setupShot(shot);

let last = performance.now() / 1000;
function frame() {
  const now = performance.now() / 1000;
  const dt = clamp(now - last, 0, 0.05);
  last = now;
  step(dt, now);
  renderer.draw(state, now, W, H);
  if (state.screen === 'fly' || state.screen === 'pause' || state.screen === 'results') {
    drawHud(ctx, W, H, state, now);
  }
  if (state.screen === 'title') drawTitle(ctx, W, H, state, now);
  if (state.screen === 'pause') drawPause(ctx, W, H);
  if (state.screen === 'results') drawResults(ctx, W, H, state);
  if (state.showHelp) drawHelp(ctx, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handle for automated playtests (read-only state + the same start the UI uses).
window.__game = {
  get screen() { return state.screen; },
  get plane() { return state.plane; },
  get ringIndex() { return state.ringIndex; },
  get score() { return state.score; },
  get camera() { return state.camera; },
  get speedKt() { return state.speedKt; },
  start: (i) => startFlight(i),
  state,
};
