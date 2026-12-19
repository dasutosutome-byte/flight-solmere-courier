// Flight HUD (compass tape, speed/altitude tapes, throttle, minimap, bearing
// arrow) and the title / help / pause / results overlays.
import { ISLANDS, RUNWAY } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = 'rgba(8,18,32,0.62)';
  ctx.strokeStyle = 'rgba(255,214,150,0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}

export function drawHud(ctx, W, H, state, time) {
  const p = state.plane;
  const hdgDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  const altFt = Math.max(0, Math.round(p.y * 3.281));
  const kt = Math.round(state.speedKt);
  ctx.textAlign = 'center';

  // --- Compass tape (top centre) with heading readout ---
  const tapeW = Math.min(520, W * 0.46), tapeX = W / 2 - tapeW / 2, tapeY = 14;
  panel(ctx, tapeX, tapeY, tapeW, 46, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(tapeX, tapeY, tapeW, 46, 10); ctx.clip();
  ctx.font = '700 14px system-ui, sans-serif';
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdgDeg / 5) * 5 + d) % 360 + 360) % 360;
    const x = W / 2 + (deg - hdgDeg > 180 ? deg - hdgDeg - 360 : deg - hdgDeg < -180 ? deg - hdgDeg + 360 : deg - hdgDeg) * (tapeW / 130);
    if (deg % 45 === 0) {
      ctx.fillStyle = deg === 0 ? '#ffd98a' : '#eaf2fb';
      ctx.fillText(CARDINALS[deg / 45], x, tapeY + 21);
    } else if (deg % 30 === 0) {
      ctx.fillStyle = 'rgba(234,242,251,0.85)';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(String(Math.round(deg / 10)).padStart(2, '0'), x, tapeY + 20);
      ctx.font = '700 14px system-ui, sans-serif';
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = deg % 15 === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, tapeY + 30); ctx.lineTo(x, tapeY + (deg % 15 === 0 ? 42 : 37)); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, tapeY + 46); ctx.lineTo(W / 2 + 8, tapeY + 46); ctx.lineTo(W / 2, tapeY + 56);
  ctx.closePath(); ctx.fill();
  panel(ctx, W / 2 - 52, tapeY + 58, 104, 30, 8);
  ctx.fillStyle = '#ffeec2'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(`HDG ${String(Math.round(hdgDeg) % 360).padStart(3, '0')}°`, W / 2, tapeY + 79);

  // --- Speed tape (left) ---
  tape(ctx, 16, H * 0.3, H * 0.4, kt, 20, 0, 200, 'SPD', 'kt', state.stalling ? '#ff6b5e' : '#8ef0c8');
  // --- Altitude tape (right) ---
  tape(ctx, W - 92, H * 0.3, H * 0.4, altFt, 200, 0, 6000, 'ALT', 'ft', '#ffd98a');

  // --- Throttle + vertical speed (bottom left) ---
  panel(ctx, 16, H - 118, 150, 102, 10);
  ctx.fillStyle = '#cfe0f2'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('THROTTLE', 30, H - 94);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(30, H - 86, 122, 14, 7); ctx.fill();
  const tg = ctx.createLinearGradient(30, 0, 152, 0);
  tg.addColorStop(0, '#57d98a'); tg.addColorStop(0.75, '#ffd24d'); tg.addColorStop(1, '#ff6b5e');
  ctx.fillStyle = tg;
  ctx.beginPath(); ctx.roundRect(30, H - 86, 122 * p.throttle, 14, 7); ctx.fill();
  ctx.fillStyle = '#ffeec2'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(`${Math.round(p.throttle * 100)}%`, 30, H - 52);
  const vsi = Math.round(state.vspeed * 196.85);
  ctx.fillStyle = vsi >= 0 ? '#8ef0c8' : '#ffb59d'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`V/S ${vsi >= 0 ? '▲ +' : '▼ '}${vsi} fpm`, 30, H - 30);

  // --- Ring / timer / score (top left) ---
  panel(ctx, 16, 14, 216, 96, 10);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(state.route.name.toUpperCase(), 30, 38);
  ctx.fillStyle = '#eaf2fb'; ctx.font = '700 16px system-ui, sans-serif';
  const total = state.rings.length;
  ctx.fillText(state.ringIndex < total ? `◎ Ring ${state.ringIndex + 1} / ${total}` : '◎ Land on the runway!', 30, 62);
  ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#cfe0f2';
  ctx.fillText(`⏱ ${fmtTime(state.elapsed)}    ★ ${state.score.toLocaleString()}`, 30, 86);

  // --- Minimap (top right) ---
  const mm = 168, mx = W - mm - 16, my = 14;
  panel(ctx, mx, my, mm, mm, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mm, mm, 12); ctx.clip();
  ctx.fillStyle = 'rgba(16,52,84,0.9)'; ctx.fillRect(mx, my, mm, mm);
  const scale = mm / 15000, ox = mx + mm / 2, oy = my + mm * 0.78;
  const toMap = (x, z) => [ox + x * scale, oy - z * scale];
  for (const isl of ISLANDS) {
    const [ix, iy] = toMap(isl.x, isl.z);
    ctx.fillStyle = '#4d8a52';
    ctx.beginPath(); ctx.ellipse(ix, iy, isl.r * scale * 0.84, isl.r * scale * 0.78, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#6fae63';
    ctx.beginPath(); ctx.ellipse(ix, iy, isl.r * scale * 0.55, isl.r * scale * 0.5, 0, 0, 7); ctx.fill();
  }
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
  ctx.fillStyle = '#f5f2e4'; ctx.fillRect(rx - 2, ry - 8, 4, 16);
  state.rings.forEach((ring, i) => {
    const [gx, gy] = toMap(ring.x, ring.z);
    ctx.strokeStyle = i < state.ringIndex ? '#57d98a' : i === state.ringIndex ? '#ffe9a8' : 'rgba(255,184,77,0.8)';
    ctx.lineWidth = i === state.ringIndex ? 2.6 : 1.6;
    ctx.beginPath(); ctx.arc(gx, gy, i === state.ringIndex ? 6 + Math.sin(time * 5) * 1.4 : 4.4, 0, 7); ctx.stroke();
  });
  const [px, py] = toMap(p.x, p.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#ffeec2'; ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('N', mx + mm / 2, my + 15);
  ctx.restore();

  // --- Bearing arrow to next target (under compass) ---
  const target = state.ringIndex < total ? state.rings[state.ringIndex] : RUNWAY;
  const bearing = Math.atan2(target.x - p.x, target.z - p.z);
  let rel = bearing - p.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const dist = Math.round(Math.hypot(target.x - p.x, target.z - p.z));
  ctx.save();
  ctx.translate(W / 2, 128); ctx.rotate(rel);
  ctx.fillStyle = Math.abs(rel) < 0.12 ? '#57d98a' : '#ffd98a';
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(10, 9); ctx.lineTo(0, 3); ctx.lineTo(-10, 9); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(234,242,251,0.92)'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`${dist.toLocaleString()} m`, W / 2, 162);

  // --- Centre messages / warnings ---
  if (state.message && time < state.messageUntil) {
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(8,18,32,0.55)';
    const tw = ctx.measureText(state.message).width + 44;
    ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, H * 0.2, tw, 54, 14); ctx.fill();
    ctx.fillStyle = '#ffeec2';
    ctx.fillText(state.message, W / 2, H * 0.2 + 38);
  }
  if (state.stalling && Math.sin(time * 10) > -0.2) {
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillStyle = '#ff5347'; ctx.shadowColor = '#ff5347'; ctx.shadowBlur = 16;
    ctx.fillText('⚠ STALL — NOSE DOWN, ADD POWER ⚠', W / 2, H * 0.3);
    ctx.shadowBlur = 0;
  }
  if (state.gust > 0.55 && state.route.palette === 'storm') {
    ctx.font = '800 17px system-ui, sans-serif'; ctx.fillStyle = '#bfe9ff';
    ctx.fillText('💨 GUST!', W / 2, H * 0.34);
  }
  // Controls hint (fades after the first seconds of a flight).
  if (state.elapsed < 9 && state.screen === 'fly') {
    ctx.globalAlpha = clamp(9 - state.elapsed, 0, 1) * 0.92;
    panel(ctx, W / 2 - 330, H - 52, 660, 38, 10);
    ctx.fillStyle = '#eaf2fb'; ctx.font = '600 14.5px system-ui, sans-serif';
    ctx.fillText('←→ roll · ↑↓ pitch · Shift/Ctrl throttle · Space boost · C camera · P pause · H help', W / 2, H - 28);
    ctx.globalAlpha = 1;
  }
}

function tape(ctx, x, y, h, value, step, min, max, label, unit, col) {
  panel(ctx, x, y, 76, h, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 76, h, 10); ctx.clip();
  const pxPer = h / (step * 6);
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'right';
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v <= value + step * 3; v += step) {
    if (v < min || v > max) continue;
    const yy = y + h / 2 - (v - value) * pxPer;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 52, yy); ctx.lineTo(x + 66, yy); ctx.stroke();
    ctx.fillStyle = 'rgba(234,242,251,0.9)';
    ctx.fillText(v.toLocaleString(), x + 48, yy + 4);
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(8,18,32,0.92)';
  ctx.strokeStyle = col; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.roundRect(x + 4, y + h / 2 - 17, 68, 34, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.font = '800 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(Math.round(value).toLocaleString(), x + 38, y + h / 2 + 6);
  ctx.fillStyle = '#cfe0f2'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(`${label} ${unit}`, x + 38, y - 8);
}

// ---------------- Overlays ----------------

export function drawTitle(ctx, W, H, state, time) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,14,28,0.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.shadowColor = 'rgba(255,170,80,0.8)'; ctx.shadowBlur = 34;
  ctx.fillStyle = '#fff3d6';
  ctx.font = `900 ${Math.min(84, W * 0.066)}px Georgia, serif`;
  ctx.fillText('SOLMERE COURIER', W / 2, H * 0.17);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe3ae'; ctx.font = 'italic 600 21px Georgia, serif';
  ctx.fillText('Thread the sky-rings over the dawn archipelago — then bring her home.', W / 2, H * 0.225);
  // Route cards.
  const cardW = Math.min(330, W * 0.28), cardH = 148, gap = 22;
  const totalW = cardW * 3 + gap * 2, x0 = W / 2 - totalW / 2, y0 = H * 0.62;
  state.routeCards = [];
  const skies = [['#2e4a7a', '#f7c489'], ['#3a2a63', '#f27d4d'], ['#1c2733', '#7d8b96']];
  state.routes.forEach((route, i) => {
    const x = x0 + i * (cardW + gap);
    const sel = i === state.selectedRoute;
    state.routeCards.push({ x, y: y0, w: cardW, h: cardH, i });
    ctx.save();
    if (sel) { ctx.shadowColor = '#ffbe6b'; ctx.shadowBlur = 26; }
    const g = ctx.createLinearGradient(0, y0, 0, y0 + cardH);
    g.addColorStop(0, skies[i][0]); g.addColorStop(1, skies[i][1]);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(x, y0, cardW, cardH, 16); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = sel ? '#ffe9a8' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = sel ? 3.4 : 1.6; ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${route.name}`, x + cardW / 2, y0 + 36);
    ctx.font = '600 14.5px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
    wrapText(ctx, route.blurb, x + cardW / 2, y0 + 62, cardW - 36, 20);
    const best = state.best[route.id];
    ctx.font = '700 13.5px system-ui, sans-serif'; ctx.fillStyle = '#ffeec2';
    ctx.fillText(best ? `Best ${fmtTime(best.time)} · ★ ${best.score.toLocaleString()} · ${best.grade}` : 'No delivery yet', x + cardW / 2, y0 + cardH - 16);
  });
  const blink = 0.65 + 0.35 * Math.sin(time * 3.4);
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ffffff'; ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click a route to take off', W / 2, y0 + cardH + 46);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(234,242,251,0.88)'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('←→ / A D roll · ↑↓ / W S pitch · Shift / Ctrl throttle · mouse steers · Space boost · C cockpit · H help', W / 2, H - 26);
}

export function drawHelp(ctx, W, H) {
  ctx.fillStyle = 'rgba(5,12,24,0.72)'; ctx.fillRect(0, 0, W, H);
  const w = Math.min(640, W * 0.9), h = 470, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffeec2';
  ctx.font = '900 30px Georgia, serif';
  ctx.fillText('How to fly', W / 2, y + 48);
  const rows = [
    ['← →  or  A / D', 'Roll — bank to turn'],
    ['↑ ↓  or  W / S', 'Pitch — climb and dive'],
    ['Mouse', 'Steer toward the pointer'],
    ['Shift / Ctrl  or  + / −', 'Throttle up / down'],
    ['Space (hold)', 'Boost — extra power, extra noise'],
    ['C', 'Chase ⇄ cockpit camera'],
    ['P / Esc', 'Pause'],
    ['R', 'Restart the route'],
    ['M', 'Mute'],
    ['H', 'This help'],
  ];
  ctx.font = '600 16.5px system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    const yy = y + 92 + i * 30;
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd98a'; ctx.fillText(k, W / 2 - 18, yy);
    ctx.textAlign = 'left'; ctx.fillStyle = '#eaf2fb'; ctx.fillText(v, W / 2 + 18, yy);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#cfe0f2'; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Fly through every glowing ring in order, then land gently on the runway.', W / 2, y + h - 58);
  ctx.fillText('Too slow and she stalls. Too steep or fast at touchdown and she breaks.', W / 2, y + h - 34);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(5,12,24,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffeec2';
  ctx.font = '900 44px Georgia, serif';
  ctx.fillText('Paused', W / 2, H / 2 - 12);
  ctx.font = '600 18px system-ui, sans-serif'; ctx.fillStyle = '#eaf2fb';
  ctx.fillText('P or Esc to resume · R to restart · Q for the title screen', W / 2, H / 2 + 30);
}

export function drawResults(ctx, W, H, state) {
  const r = state.result;
  ctx.fillStyle = 'rgba(5,12,24,0.58)'; ctx.fillRect(0, 0, W, H);
  const w = Math.min(560, W * 0.92), h = 430, x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffeec2'; ctx.font = '900 36px Georgia, serif';
  ctx.fillText(r.title, W / 2, y + 58);
  ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = '#cfe0f2';
  ctx.fillText(r.subtitle, W / 2, y + 90);
  // Grade medallion.
  const gy = y + 168;
  ctx.fillStyle = r.grade === 'S' ? '#ffd24d' : r.grade === 'A' ? '#57d98a' : r.grade === 'B' ? '#7dc4ff' : '#c9b48f';
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 30;
  ctx.beginPath(); ctx.arc(W / 2, gy, 46, 0, 7); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#14202f'; ctx.font = '900 52px Georgia, serif';
  ctx.fillText(r.grade, W / 2, gy + 19);
  ctx.font = '700 18px system-ui, sans-serif'; ctx.fillStyle = '#eaf2fb';
  const lines = [
    `Rings threaded   ${r.rings} / ${r.totalRings}`,
    `Flight time   ${fmtTime(r.time)}`,
    `Touchdown   ${r.touchdown}`,
    `Score   ★ ${r.score.toLocaleString()}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 248 + i * 30));
  if (r.newBest) {
    ctx.fillStyle = '#ffd98a'; ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('★ New best delivery on this route! ★', W / 2, y + h - 62);
  }
  ctx.fillStyle = '#ffffff'; ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('ENTER fly again · Q title screen', W / 2, y + h - 30);
}

function wrapText(ctx, text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), cx, yy); yy += lineH; line = '';
    }
    line += word + ' ';
  }
  if (line.trim()) ctx.fillText(line.trim(), cx, yy);
}
