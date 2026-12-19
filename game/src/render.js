// Pseudo-3D canvas renderer: projected heightfield archipelago, sea, sky-rings,
// runway, scenery billboards, and the courier plane in chase / cockpit view.
import { terrainHeight, RUNWAY, LIGHTHOUSE, RING_RADIUS } from './world.js';

export function hexRgb(hex) {
  if (hex.startsWith('rgb')) return hex.match(/\d+/g).slice(0, 3).map(Number);
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
export function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Renderer {
  constructor(ctx, scenery) { this.ctx = ctx; this.scenery = scenery; }

  // Camera from plane state; chase sits behind/above, cockpit at the pilot's eyes.
  setCamera(state, W, H) {
    const p = state.plane;
    const sinH = Math.sin(p.heading), cosH = Math.cos(p.heading);
    const back = state.camera === 'cockpit' ? 0 : 30;
    const up = state.camera === 'cockpit' ? 2.2 : 9.5;
    this.cam = {
      x: p.x - sinH * back, z: p.z - cosH * back, y: p.y + up,
      sinH, cosH, heading: p.heading, pitch: p.pitch, roll: p.roll,
    };
    this.W = W; this.H = H;
    this.focal = H * 1.05;
    this.cx = W / 2;
    this.horizon = H * 0.47 + Math.tan(p.pitch) * this.focal * 0.85;
    this.rollVis = -p.roll * 0.5;
  }

  project(x, y, z) {
    const c = this.cam;
    const dx = x - c.x, dz = z - c.z;
    const fwd = dx * c.sinH + dz * c.cosH;
    if (fwd < 4) return null;
    const lat = dx * c.cosH - dz * c.sinH;
    let sx = this.cx + (lat / fwd) * this.focal;
    let sy = this.horizon - ((y - c.y) / fwd) * this.focal;
    // Partial roll of the world around screen centre sells the bank.
    const rx = sx - this.cx, ry = sy - this.H * 0.5;
    const cos = Math.cos(this.rollVis), sin = Math.sin(this.rollVis);
    sx = this.cx + rx * cos - ry * sin;
    sy = this.H * 0.5 + rx * sin + ry * cos;
    return { x: sx, y: sy, d: fwd, s: this.focal / fwd };
  }

  draw(state, time, W, H) {
    const pal = state.palette;
    this.setCamera(state, W, H);
    this.sky(pal, state, time);
    this.sea(pal, state, time);
    this.terrain(pal);
    this.runway(pal, state, time);
    this.sceneryDraw(pal, state, time);
    this.rings(pal, state, time);
    this.clouds(pal, state, time);
    this.birds(pal, time);
    this.particles(state);
    if (state.camera === 'cockpit') this.cockpit(pal, state, time);
    else this.planeChase(pal, state, time);
    if (state.route.palette === 'storm' && state.screen === 'fly') this.rain(time);
    this.vignette(state);
  }

  sky(pal, state, time) {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(this.horizon, 1));
    g.addColorStop(0, pal.skyTop); g.addColorStop(0.55, pal.skyMid);
    g.addColorStop(0.85, pal.skyLow); g.addColorStop(1, pal.horizon);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Early stars in the upper sky for dawn/storm palettes.
    if (state.route.palette !== 'sunset') {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 70; i++) {
        const sx = ((i * 173.3 + state.plane.heading * -140) % W + W) % W;
        const sy = (i * 97.7) % (H * 0.3);
        ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(time * 0.7 + i));
        ctx.fillRect(sx, sy, 1.6, 1.6);
      }
      ctx.globalAlpha = 1;
    }
    // Sun disc + glow, placed by azimuth relative to heading.
    let rel = pal.sunAz - this.cam.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    if (Math.abs(rel) < 1.4) {
      const sx = this.cx + Math.tan(rel) * this.focal;
      const sy = this.horizon - Math.tan(pal.sunEl) * this.focal;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.55);
      glow.addColorStop(0, pal.sunGlow); glow.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = pal.sun;
      ctx.beginPath(); ctx.arc(sx, sy, H * 0.046, 0, 7); ctx.fill();
      this.sunScreen = { x: sx, y: sy };
    } else this.sunScreen = null;
  }

  sea(pal, state, time) {
    const { ctx, W, H } = this;
    const top = clamp(this.horizon, 0, H);
    const g = ctx.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, mix(pal.seaShallow, pal.horizon, 0.45));
    g.addColorStop(0.25, pal.seaShallow); g.addColorStop(1, pal.seaDeep);
    ctx.fillStyle = g; ctx.fillRect(0, top, W, H - top);
    // Sun glitter path: shimmering dashes converging toward the sun azimuth.
    if (this.sunScreen) {
      for (let i = 0; i < 130; i++) {
        const t = (i * 0.618 + (time * 0.03) % 1) % 1;
        const y = top + Math.pow(t, 1.7) * (H - top);
        const spread = 14 + t * W * 0.16;
        const x = this.sunScreen.x + Math.sin(i * 39.7) * spread + Math.sin(time * 2 + i) * 6 * t;
        ctx.fillStyle = pal.glitter + (0.5 * (1 - t) + 0.12) + ')';
        ctx.fillRect(x, y, 3 + t * 26, 1.6 + t * 2);
      }
    }
    // Wave sparkle across the water.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 90; i++) {
      const t = ((i * 0.7549 + state.plane.z * 0.00004) % 1 + 1) % 1;
      const y = top + Math.pow(t, 1.6) * (H - top);
      const x = ((i * 271.3 + state.plane.x * -0.02) % W + W) % W;
      ctx.fillRect(x, y, 2 + t * 14, 1.3);
    }
  }

  terrain(pal) {
    const { ctx } = this;
    const c = this.cam;
    const ROWS = 36, COLS = 42;
    const dists = [];
    for (let i = 0; i <= ROWS; i++) dists.push(55 * Math.pow(1.16, i)); // 55m .. ~11km
    // Sample grid once per frame.
    const grid = [];
    for (let r = 0; r <= ROWS; r++) {
      const d = dists[r], row = [];
      for (let col = 0; col <= COLS; col++) {
        const lat = (col / COLS - 0.5) * 2.3 * d;
        const wx = c.x + c.sinH * d + c.cosH * lat;
        const wz = c.z + c.cosH * d - c.sinH * lat;
        const h = terrainHeight(wx, wz);
        row.push({ wx, wz, h, p: this.project(wx, Math.max(h, 0), wz) });
      }
      grid.push(row);
    }
    for (let r = ROWS - 1; r >= 0; r--) {
      const fogT = clamp((dists[r] - 1600) / 7500, 0, 0.88);
      for (let col = 0; col < COLS; col++) {
        const a = grid[r][col], b = grid[r][col + 1], cc = grid[r + 1][col + 1], dd = grid[r + 1][col];
        const hMax = Math.max(a.h, b.h, cc.h, dd.h);
        if (hMax < -14 || !a.p || !b.p || !cc.p || !dd.p) continue;
        const hAvg = (a.h + b.h + cc.h + dd.h) / 4;
        let base;
        if (hAvg < 1.5) base = mix(pal.seaShallow, pal.sand, clamp((hAvg + 14) / 16, 0, 1) * 0.75);
        else if (hAvg < 10) base = pal.sand;
        else if (hAvg < 190) base = mix(pal.grassLow, pal.grassHigh, hAvg / 190);
        else if (hAvg < 330) base = mix(pal.grassHigh, pal.rock, (hAvg - 190) / 140);
        else if (hAvg < 430) base = mix(pal.rock, pal.snow, (hAvg - 330) / 100);
        else base = pal.snow;
        // Slope shading: faces tilted toward the sun read brighter.
        const slope = clamp(((b.h + cc.h) - (a.h + dd.h)) / (dists[r] * 0.16 + 55), -1, 1);
        const colr = slope > 0 ? mix(base, '#fff6e0', slope * 0.11)
                               : mix(base, '#16283a', -slope * 0.15);
        ctx.fillStyle = fogT > 0.02 ? mix(colr, pal.horizon, fogT) : colr;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(cc.p.x, cc.p.y); ctx.lineTo(dd.p.x, dd.p.y);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.1; ctx.stroke();
      }
    }
  }

  runway(pal, state, time) {
    const { ctx } = this;
    const R = RUNWAY;
    const hw = R.width / 2, hl = R.length / 2;
    const corner = (lx, lz) => this.project(R.x + lx, R.y + 1.5, R.z + lz);
    const pts = [corner(-hw, -hl), corner(hw, -hl), corner(hw, hl), corner(-hw, hl)];
    if (pts.some(p => !p)) return;
    ctx.fillStyle = '#3a3f47';
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, pts[0].s * 1.4); ctx.stroke();
    // Centreline dashes + threshold bars.
    ctx.fillStyle = '#f5f2e4';
    for (let i = 0; i < 12; i++) {
      const z0 = -hl + 60 + i * 74;
      const a = corner(-2.2, z0), b = corner(2.2, z0), c2 = corner(2.2, z0 + 38), d = corner(-2.2, z0 + 38);
      if (!a || !b || !c2 || !d) continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d.x, d.y); ctx.fill();
    }
    for (const end of [-hl + 18, hl - 44]) {
      for (let i = -3; i <= 3; i++) {
        const a = corner(i * 8 - 2.4, end), b = corner(i * 8 + 2.4, end), c2 = corner(i * 8 + 2.4, end + 26), d = corner(i * 8 - 2.4, end + 26);
        if (!a || !b || !c2 || !d) continue;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(d.x, d.y); ctx.fill();
      }
    }
    // Edge lights, pulsing brighter once the runway is the active target.
    const active = state.ringIndex >= state.rings.length;
    const pulse = active ? 0.65 + 0.35 * Math.sin(time * 4) : 0.5;
    for (let i = 0; i <= 16; i++) {
      for (const side of [-hw - 6, hw + 6]) {
        const p = corner(side, -hl + i * (R.length / 16));
        if (!p) continue;
        const r = clamp(p.s * 3.2, 1, 7);
        ctx.fillStyle = `rgba(255,214,120,${pulse})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff2c8';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      }
    }
    if (active) {
      const p = corner(0, -hl - 130);
      if (p) {
        ctx.fillStyle = 'rgba(255,240,200,0.95)';
        ctx.font = `700 ${clamp(p.s * 26, 12, 30)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('▼ LAND HERE ▼', p.x, p.y - 14);
      }
    }
  }

  sceneryDraw(pal, state, time) {
    const { ctx } = this;
    const items = [];
    for (const t of this.scenery.trees) {
      const p = this.project(t.x, t.y, t.z);
      if (p && p.d < 3200 && p.x > -60 && p.x < this.W + 60) items.push({ d: p.d, p, t, kind: 'tree' });
    }
    for (const hs of this.scenery.houses) {
      const p = this.project(hs.x, hs.y, hs.z);
      if (p && p.d < 4200 && p.x > -80 && p.x < this.W + 80) items.push({ d: p.d, p, t: hs, kind: 'house' });
    }
    items.sort((a, b) => b.d - a.d);
    for (const it of items) {
      const p = it.p;
      if (it.kind === 'tree') {
        const h = clamp(p.s * 26 * it.t.s, 2, 90), w = h * 0.42;
        const fogT = clamp((it.d - 1400) / 2600, 0, 0.8);
        ctx.fillStyle = mix(mix('#1e4d2e', '#3f7d46', it.t.tint), pal.horizon, fogT);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - h); ctx.lineTo(p.x - w / 2, p.y - h * 0.25); ctx.lineTo(p.x + w / 2, p.y - h * 0.25);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - h * 0.72); ctx.lineTo(p.x - w * 0.62, p.y); ctx.lineTo(p.x + w * 0.62, p.y);
        ctx.closePath(); ctx.fill();
      } else {
        const s = clamp(p.s * 22, 2, 64);
        ctx.fillStyle = mix('#e8dcc4', '#c9a37e', it.t.hue);
        ctx.fillRect(p.x - s / 2, p.y - s * 0.55, s, s * 0.55);
        ctx.fillStyle = mix('#9c4a38', '#6e4a5a', it.t.hue);
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.62, p.y - s * 0.55); ctx.lineTo(p.x, p.y - s * 0.95); ctx.lineTo(p.x + s * 0.62, p.y - s * 0.55);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        ctx.fillRect(p.x - s * 0.12, p.y - s * 0.38, s * 0.24, s * 0.26);
      }
    }
    // Lighthouse with rotating beam.
    const lp = this.project(LIGHTHOUSE.x, terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z), LIGHTHOUSE.z);
    if (lp && lp.d < 6000) {
      const h = clamp(lp.s * 74, 6, 240), w = h * 0.2;
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#c8402e' : '#f2ead8';
        const y0 = lp.y - h * i / 5, y1 = lp.y - h * (i + 1) / 5;
        ctx.beginPath();
        ctx.moveTo(lp.x - w / 2 * (1 - i * 0.07), y0); ctx.lineTo(lp.x + w / 2 * (1 - i * 0.07), y0);
        ctx.lineTo(lp.x + w / 2 * (1 - (i + 1) * 0.07), y1); ctx.lineTo(lp.x - w / 2 * (1 - (i + 1) * 0.07), y1);
        ctx.fill();
      }
      ctx.fillStyle = '#2c3440'; ctx.fillRect(lp.x - w * 0.34, lp.y - h * 1.1, w * 0.68, h * 0.12);
      const beamA = time * 0.7;
      const bx = lp.x + Math.cos(beamA) * h * 2.6, by = lp.y - h * 1.04 + Math.sin(beamA) * h * 0.25;
      const bg = ctx.createLinearGradient(lp.x, lp.y - h, bx, by);
      bg.addColorStop(0, 'rgba(255,240,180,0.5)'); bg.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.moveTo(lp.x, lp.y - h * 1.08); ctx.lineTo(bx, by - h * 0.22); ctx.lineTo(bx, by + h * 0.22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6cf';
      ctx.beginPath(); ctx.arc(lp.x, lp.y - h * 1.04, clamp(lp.s * 5, 2, 10), 0, 7); ctx.fill();
    }
  }

  rings(pal, state, time) {
    const { ctx } = this;
    const drawn = [];
    state.rings.forEach((ring, i) => {
      const c = this.project(ring.x, ring.y, ring.z);
      if (c && c.d < 9000 && !(i < state.ringIndex && c.d < 380)) drawn.push({ ring, i, c });
    });
    drawn.sort((a, b) => b.c.d - a.c.d);
    for (const { ring, i, c } of drawn) {
      const isNext = i === state.ringIndex;
      const done = i < state.ringIndex;
      // Ring circle in the plane facing the course direction.
      const pts = [];
      for (let k = 0; k <= 28; k++) {
        const a = k / 28 * Math.PI * 2;
        const lx = Math.cos(a) * RING_RADIUS, ly = Math.sin(a) * RING_RADIUS;
        const wx = ring.x + Math.cos(ring.dir) * lx;
        const wz = ring.z - Math.sin(ring.dir) * lx;
        const p = this.project(wx, ring.y + ly, wz);
        if (!p) { pts.length = 0; break; }
        pts.push(p);
      }
      if (!pts.length) continue;
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 5) : 1;
      const baseCol = done ? '#57d98a' : isNext ? pal.ringNext : pal.ring;
      ctx.save();
      ctx.globalAlpha = done ? 0.35 : isNext ? pulse : 0.72;
      ctx.strokeStyle = baseCol;
      ctx.lineWidth = clamp(c.s * (isNext ? 16 : 11), 2.4, 36);
      ctx.shadowColor = baseCol; ctx.shadowBlur = isNext ? 38 : 16;
      ctx.beginPath();
      pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (!done) { // translucent disc so the hoop reads at distance
        ctx.globalAlpha *= 0.16; ctx.fillStyle = baseCol;
        ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.closePath(); ctx.fill(); ctx.globalAlpha = done ? 0.35 : isNext ? pulse : 0.72;
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = clamp(c.s * 3, 0.8, 7);
      ctx.beginPath();
      pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.stroke();
      ctx.restore();
      if (isNext) {
        // Beacon column + bouncing chevron + distance label.
        const top = this.project(ring.x, ring.y + 420, ring.z);
        const bot = this.project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
        if (top && bot) {
          const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
          g.addColorStop(0, 'rgba(255,220,130,0)'); g.addColorStop(0.5, 'rgba(255,220,130,0.20)'); g.addColorStop(1, 'rgba(255,220,130,0)');
          ctx.fillStyle = g;
          const w = clamp(c.s * 46, 4, 90);
          ctx.fillRect(c.x - w / 2, top.y, w, bot.y - top.y);
        }
        const bob = Math.sin(time * 4) * 7;
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.moveTo(c.x - 16, c.y - clamp(c.s * RING_RADIUS, 8, 190) - 34 + bob);
        ctx.lineTo(c.x + 16, c.y - clamp(c.s * RING_RADIUS, 8, 190) - 34 + bob);
        ctx.lineTo(c.x, c.y - clamp(c.s * RING_RADIUS, 8, 190) - 14 + bob);
        ctx.closePath(); ctx.fill();
        ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(10,20,35,0.55)';
        const label = `RING ${i + 1} · ${Math.round(c.d)} m`;
        const tw = ctx.measureText(label).width + 18;
        ctx.beginPath(); ctx.roundRect(c.x - tw / 2, c.y + clamp(c.s * RING_RADIUS, 8, 190) + 12, tw, 24, 8); ctx.fill();
        ctx.fillStyle = '#ffeec2';
        ctx.fillText(label, c.x, c.y + clamp(c.s * RING_RADIUS, 8, 190) + 29);
      }
    }
  }

  clouds(pal, state, time) {
    const { ctx } = this;
    const list = [];
    for (const cl of this.scenery.clouds) {
      const drift = (time * (4 + state.route.wind)) % 20000;
      const p = this.project(cl.x + drift * 0.4, cl.y, cl.z);
      if (p && p.d < 11000 && p.x > -500 && p.x < this.W + 500) list.push({ cl, p });
    }
    list.sort((a, b) => b.p.d - a.p.d);
    for (const { cl, p } of list) {
      const w = clamp(p.s * cl.s, 8, 900);
      const alpha = clamp(0.92 - p.d / 11000, 0.18, 0.72);
      // Shadow on the surface below.
      const sh = this.project(cl.x, 2, cl.z);
      if (sh && sh.d < 6000) {
        ctx.fillStyle = 'rgba(8,24,40,0.16)';
        ctx.beginPath(); ctx.ellipse(sh.x, sh.y, w * 0.55, w * 0.1, 0, 0, 7); ctx.fill();
      }
      for (let i = 0; i < cl.puff; i++) {
        const ox = (i - cl.puff / 2) * w * 0.22 + Math.sin(cl.seed + i * 2.4) * w * 0.06;
        const oy = Math.cos(cl.seed * 2 + i * 1.7) * w * 0.045;
        const r = w * (0.2 + 0.09 * Math.sin(cl.seed + i * 3.1) ** 2);
        ctx.fillStyle = pal.cloudShade + alpha * 0.75 + ')';
        ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy + r * 0.32, r, r * 0.52, 0, 0, 7); ctx.fill();
        ctx.fillStyle = pal.cloud + alpha + ')';
        ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy, r, r * 0.55, 0, 0, 7); ctx.fill();
      }
    }
  }

  birds(pal, time) {
    const { ctx } = this;
    const flocks = [[-1500, 520, 2600], [1800, 610, 4600], [-600, 700, 7600]];
    ctx.strokeStyle = 'rgba(25,35,50,0.8)'; ctx.lineWidth = 2;
    for (const [fx, fy, fz] of flocks) {
      for (let i = 0; i < 7; i++) {
        const a = time * 0.12 + i * 0.55;
        const x = fx + Math.cos(a) * (260 + i * 36), z = fz + Math.sin(a) * (260 + i * 36);
        const p = this.project(x, fy + Math.sin(time + i) * 14, z);
        if (!p || p.d > 5000) continue;
        const s = clamp(p.s * 7, 1.5, 13), flap = Math.sin(time * 9 + i * 1.3) * s * 0.55;
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y + flap); ctx.quadraticCurveTo(p.x, p.y - s * 0.4, p.x, p.y);
        ctx.quadraticCurveTo(p.x, p.y - s * 0.4, p.x + s, p.y + flap);
        ctx.stroke();
      }
    }
  }

  particles(state) {
    const { ctx } = this;
    for (const pt of state.particles) {
      const p = this.project(pt.x, pt.y, pt.z);
      if (!p) continue;
      const r = clamp(p.s * pt.size, 0.6, 26);
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * 0.9;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Detailed rear three-quarter courier plane, banking with the flight model.
  planeChase(pal, state, time) {
    const { ctx, W, H } = this;
    const p = state.plane;
    const cx = W / 2, cy = H * 0.635 - p.pitch * H * 0.1;
    const S = H / 720 * 0.86;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.roll * 0.92);
    ctx.scale(S, S);
    // Soft shadow blob is drawn in world space by main via particles; here: glow rim.
    const body = ctx.createLinearGradient(0, -70, 0, 60);
    body.addColorStop(0, '#f6e8d2'); body.addColorStop(0.45, '#e4572e'); body.addColorStop(1, '#9c3418');
    const wingGrad = ctx.createLinearGradient(-260, 0, 260, 0);
    wingGrad.addColorStop(0, '#b23c1c'); wingGrad.addColorStop(0.5, '#f07840'); wingGrad.addColorStop(1, '#b23c1c');
    // Main wing (high-wing courier) with cream tips and ailerons.
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-252, 6); ctx.quadraticCurveTo(-120, -22, -34, -16);
    ctx.lineTo(34, -16); ctx.quadraticCurveTo(120, -22, 252, 6);
    ctx.lineTo(238, 26); ctx.quadraticCurveTo(110, 8, 30, 10);
    ctx.lineTo(-30, 10); ctx.quadraticCurveTo(-110, 8, -238, 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e8d2';
    ctx.fillRect(-252, 2, 34, 16); ctx.fillRect(218, 2, 34, 16);
    ctx.strokeStyle = 'rgba(90,30,10,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-190, 16); ctx.lineTo(-70, 4); ctx.moveTo(190, 16); ctx.lineTo(70, 4); ctx.stroke();
    // Wing struts.
    ctx.strokeStyle = '#7a2c12'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-120, -8); ctx.lineTo(-26, 44); ctx.moveTo(120, -8); ctx.lineTo(26, 44);
    ctx.stroke();
    // Tailplane + fin.
    ctx.fillStyle = '#d94f24';
    ctx.beginPath();
    ctx.moveTo(-96, 58); ctx.quadraticCurveTo(0, 44, 96, 58); ctx.lineTo(84, 72); ctx.quadraticCurveTo(0, 60, -84, 72);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 62); ctx.quadraticCurveTo(-4, 6, 6, -34); ctx.quadraticCurveTo(16, 8, 12, 62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e8d2';
    ctx.beginPath(); ctx.arc(3, 8, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#e4572e'; ctx.font = '900 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('S', 3, 12);
    // Fuselage.
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.bezierCurveTo(30, -80, 40, -38, 38, 6);
    ctx.bezierCurveTo(36, 44, 22, 70, 0, 76);
    ctx.bezierCurveTo(-22, 70, -36, 44, -38, 6);
    ctx.bezierCurveTo(-40, -38, -30, -80, 0, -86);
    ctx.fill();
    // Cream cheatline + mail satchel stripe.
    ctx.fillStyle = '#f6e8d2';
    ctx.beginPath();
    ctx.moveTo(-37, 18); ctx.quadraticCurveTo(0, 30, 37, 18); ctx.lineTo(35, 34); ctx.quadraticCurveTo(0, 46, -35, 34);
    ctx.closePath(); ctx.fill();
    // Canopy with lit instrument glow inside.
    const canopy = ctx.createLinearGradient(0, -78, 0, -18);
    canopy.addColorStop(0, 'rgba(190,230,255,0.95)');
    canopy.addColorStop(0.55, 'rgba(70,120,160,0.9)');
    canopy.addColorStop(1, 'rgba(255,190,90,0.95)');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.moveTo(0, -80);
    ctx.bezierCurveTo(24, -76, 30, -52, 28, -28);
    ctx.quadraticCurveTo(0, -16, -28, -28);
    ctx.bezierCurveTo(-30, -52, -24, -76, 0, -80);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-16, -70); ctx.quadraticCurveTo(-22, -48, -18, -32); ctx.stroke();
    // Pilot silhouette + headset.
    ctx.fillStyle = 'rgba(30,26,34,0.85)';
    ctx.beginPath(); ctx.arc(0, -46, 11, 0, 7); ctx.fill();
    ctx.fillRect(-13, -38, 26, 16);
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -48, 12, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    // Instrument dots glowing through the glass.
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 ? '#8ef0c8' : '#ffd98a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 7;
      ctx.beginPath(); ctx.arc(i * 9, -24, 2.6, 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
    // Nose + spinning propeller blur.
    ctx.fillStyle = '#8c2f12';
    ctx.beginPath(); ctx.ellipse(0, -84, 17, 12, 0, 0, 7); ctx.fill();
    const propA = time * (14 + state.plane.throttle * 46);
    ctx.save(); ctx.translate(0, -88);
    ctx.fillStyle = 'rgba(240,240,235,0.13)';
    ctx.beginPath(); ctx.ellipse(0, 0, 86, 30, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(250,250,245,0.35)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 0, 86, 30, 0, 0, 7); ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const a = propA + i * Math.PI;
      ctx.strokeStyle = 'rgba(60,40,30,0.75)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -78, Math.sin(a) * -26);
      ctx.lineTo(Math.cos(a) * 78, Math.sin(a) * 26);
      ctx.stroke();
    }
    ctx.fillStyle = '#f6e8d2';
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
    ctx.restore();
    // Fixed gear + wheel spats.
    ctx.strokeStyle = '#5c2410'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-24, 52); ctx.lineTo(-46, 92); ctx.moveTo(24, 52); ctx.lineTo(46, 92);
    ctx.moveTo(0, 74); ctx.lineTo(0, 96);
    ctx.stroke();
    for (const gx of [-48, 48]) {
      ctx.fillStyle = '#d94f24';
      ctx.beginPath(); ctx.ellipse(gx, 96, 13, 19, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#22262e';
      ctx.beginPath(); ctx.ellipse(gx, 106, 10, 9, 0, 0, 7); ctx.fill();
    }
    // Nav lights: red left, green right, strobing tail.
    const strobe = (time % 1) < 0.08;
    const light = (x, y, col, r) => {
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    };
    light(-250, 12, '#ff4d4d', 5); light(250, 12, '#4dff88', 5);
    if (strobe) light(0, 74, '#ffffff', 6);
    ctx.restore();
  }

  // Cockpit: windshield frame, nose + prop arc, lit instrument panel, yoke.
  cockpit(pal, state, time) {
    const { ctx, W, H } = this;
    const p = state.plane;
    const S = H / 720;
    // Nose cowl + prop blur ahead.
    ctx.save();
    ctx.translate(W / 2, H * 0.74); ctx.rotate(p.roll * 0.25); ctx.scale(S * 0.78, S * 0.78);
    ctx.fillStyle = 'rgba(245,245,240,0.10)';
    ctx.beginPath(); ctx.ellipse(0, -120, 300, 190, 0, 0, 7); ctx.fill();
    const propA = time * (14 + p.throttle * 46);
    ctx.strokeStyle = 'rgba(70,50,40,0.5)'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(propA) * -285, -120 + Math.sin(propA) * -175);
    ctx.lineTo(Math.cos(propA) * 285, -120 + Math.sin(propA) * 175);
    ctx.stroke();
    const cowl = ctx.createLinearGradient(0, -150, 0, 40);
    cowl.addColorStop(0, '#f07840'); cowl.addColorStop(1, '#9c3418');
    ctx.fillStyle = cowl;
    ctx.beginPath();
    ctx.moveTo(-120, 60); ctx.quadraticCurveTo(-95, -120, 0, -140);
    ctx.quadraticCurveTo(95, -120, 120, 60); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e8d2'; ctx.fillRect(-120, 18, 240, 13);
    ctx.restore();
    // Windshield pillars + glareshield.
    ctx.fillStyle = '#232a35';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(W * 0.1, 0); ctx.lineTo(W * 0.19, H * 0.78); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W * 0.9, 0); ctx.lineTo(W * 0.81, H * 0.78); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, W, H * 0.045);
    // Instrument panel.
    const py = H * 0.76;
    const panel = ctx.createLinearGradient(0, py, 0, H);
    panel.addColorStop(0, '#2c3542'); panel.addColorStop(1, '#141a23');
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H); ctx.lineTo(W * 0.13, py); ctx.quadraticCurveTo(W / 2, py - H * 0.045, W * 0.87, py);
    ctx.lineTo(W * 0.94, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,130,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    const gauge = (gx, gy, r, label, frac, col) => {
      ctx.fillStyle = '#0d1219';
      ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,170,0.7)'; ctx.lineWidth = 2; ctx.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
        ctx.strokeStyle = 'rgba(240,240,230,0.8)'; ctx.lineWidth = i % 5 ? 1.4 : 2.6;
        ctx.beginPath();
        ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
        ctx.lineTo(gx + Math.cos(a) * r * 0.94, gy + Math.sin(a) * r * 0.94);
        ctx.stroke();
      }
      const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
      ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.shadowColor = col; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(na) * r * 0.78, gy + Math.sin(na) * r * 0.78); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#f2e6cc'; ctx.font = `700 ${Math.max(9, r * 0.3)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(label, gx, gy + r * 0.62);
    };
    const gy = py + H * 0.115, gr = H * 0.062;
    gauge(W * 0.3, gy, gr, 'AIRSPEED', state.speedKt / 180, '#8ef0c8');
    // Artificial horizon.
    const hx = W * 0.5, hy = gy;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, gr, 0, 7); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-p.roll);
    const off = p.pitch * gr * 1.6;
    ctx.fillStyle = '#3d7ab5'; ctx.fillRect(-gr, -gr + off, gr * 2, gr);
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(-gr, off, gr * 2, gr);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-gr, off); ctx.lineTo(gr, off); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,220,170,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, gr, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(hx - gr * 0.62, hy); ctx.lineTo(hx - gr * 0.2, hy); ctx.lineTo(hx, hy + gr * 0.18);
    ctx.lineTo(hx + gr * 0.2, hy); ctx.lineTo(hx + gr * 0.62, hy);
    ctx.stroke();
    gauge(W * 0.7, gy, gr, 'ALTITUDE', (p.y * 3.281) / 4000, '#ffd98a');
    gauge(W * 0.16, gy, gr * 0.78, 'RPM', p.throttle, '#ff9d6b');
    gauge(W * 0.84, gy, gr * 0.78, 'FUEL', 0.72, '#9ad1ff');
    // Warning lamps.
    const lamp = (x, label, on, col) => {
      ctx.fillStyle = on ? col : 'rgba(255,255,255,0.14)';
      if (on) { ctx.shadowColor = col; ctx.shadowBlur = 14; }
      ctx.beginPath(); ctx.roundRect(x - 34 * S, py + H * 0.012, 68 * S, 19 * S, 5); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = on ? '#1a1206' : 'rgba(255,255,255,0.45)';
      ctx.font = `800 ${11 * S}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(label, x, py + H * 0.012 + 14 * S);
    };
    lamp(W * 0.38, 'STALL', state.stalling, '#ff5347');
    lamp(W * 0.5, 'GEAR', true, '#57d98a');
    lamp(W * 0.62, 'RING', state.ringIndex < state.rings.length, '#ffd98a');
    // Yoke.
    ctx.save();
    ctx.translate(W / 2, H * 0.97); ctx.rotate(p.roll * 0.8); ctx.scale(S, S);
    ctx.strokeStyle = '#10151d'; ctx.lineWidth = 17; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, -34); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-92, -52); ctx.quadraticCurveTo(-40, -22, 0, -30);
    ctx.quadraticCurveTo(40, -22, 92, -52);
    ctx.stroke();
    ctx.fillStyle = '#232a35';
    ctx.beginPath(); ctx.arc(0, -30, 21, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd98a'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('S', 0, -24);
    ctx.restore();
  }

  rain(time) {
    const { ctx, W, H } = this;
    ctx.strokeStyle = 'rgba(200,220,235,0.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const x = ((i * 149.3 + time * 620) % (W + 120)) - 60;
      const y = ((i * 211.7 + time * 1150) % H);
      ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 26);
    }
    ctx.stroke();
  }

  vignette(state) {
    const { ctx, W, H } = this;
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, state.stalling ? 'rgba(120,10,5,0.42)' : 'rgba(6,12,24,0.34)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}
