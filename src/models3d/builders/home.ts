import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cached, labelTexture, makeCanvas, type Kit, type Vec3 } from '../kit';
import { luminance, mixHex } from '../../catalog/colors';
import { Rng } from '../../lib/rng';
import type { BuildCtx } from '../types';

/*
 * Home goods: lamps (ceramic table, mushroom, arc floor, tripod floor, balanced-arm
 * desk, banker, LED task, globe pendant) and pet beds (donut, bolster, cave, memory
 * foam mattress, elevated cot).
 *
 * Soft goods use tiling pile textures (long faux fur, curly sherpa, brushed microsuede)
 * and linen, each with a matching bump map. UVs are laid out in metres (lathes, tubes
 * and boxes alike), so one tile is the same physical size on every surface instead of
 * stretching across a long side.
 */

type P = [number, number];
type Cv = HTMLCanvasElement | OffscreenCanvas;
type Mat = THREE.Material;

const UP = new THREE.Vector3(0, 1, 0);

/* ───────────────────────── texture helpers ───────────────────────── */

function canvasTexture(cv: Cv, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Cache a colour map and the bump map that is drawn alongside it. */
function texPair(key: string, build: () => [Cv, Cv]): { map: THREE.Texture; bump: THREE.Texture } {
  let built: [Cv, Cv] | null = null;
  const get = () => (built ??= build());
  return { map: cached(key + ':map', () => canvasTexture(get()[0], true)), bump: cached(key + ':bump', () => canvasTexture(get()[1], false)) };
}

/** Draw something at every copy of (x, y) that reaches into the tile, so the tile repeats without seams. */
function wrap(res: number, x: number, y: number, m: number, draw: (x: number, y: number) => void) {
  for (const dx of [-res, 0, res])
    for (const dy of [-res, 0, res]) {
      const X = x + dx;
      const Y = y + dy;
      if (X > -m && X < res + m && Y > -m && Y < res + m) draw(X, Y);
    }
}

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Stains, fading and matting shared by all the soft textures. */
function softWear(g: CanvasRenderingContext2D, b: CanvasRenderingContext2D | null, res: number, wear: number, r: Rng) {
  if (wear <= 0.02) return;
  for (let i = 0; i < Math.round(wear * 6); i++) {
    const x = r.float(0, res);
    const y = r.float(0, res);
    const rad = r.float(0.06, 0.2) * res;
    wrap(res, x, y, rad, (X, Y) => {
      const grd = g.createRadialGradient(X, Y, rad * 0.2, X, Y, rad);
      grd.addColorStop(0, rgba('#6b5a40', 0.2 * wear));
      grd.addColorStop(0.75, rgba('#6b5a40', 0.12 * wear));
      grd.addColorStop(1, rgba('#6b5a40', 0));
      g.fillStyle = grd;
      g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
    });
  }
  g.fillStyle = rgba('#ffffff', 0.07 * wear);
  g.fillRect(0, 0, res, res);
  if (b && wear > 0.3) {
    // flattened, matted patches: the pile loses its height
    for (let i = 0; i < Math.round(wear * 5); i++) {
      const x = r.float(0, res);
      const y = r.float(0, res);
      const rad = r.float(0.1, 0.25) * res;
      wrap(res, x, y, rad, (X, Y) => {
        const grd = b.createRadialGradient(X, Y, 0, X, Y, rad);
        grd.addColorStop(0, rgba('#6e6e6e', 0.6 * wear));
        grd.addColorStop(1, rgba('#6e6e6e', 0));
        b.fillStyle = grd;
        b.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
      });
    }
  }
}

type Pile = 'fur' | 'sherpa' | 'suede';
/**
 * Physical size of one texture tile, in metres. Tiles are large (a quarter metre or so)
 * so that stains and matted patches baked into a tile don't visibly repeat across a bed;
 * the pile itself is drawn in millimetres, so it is life-size whatever the resolution.
 */
const PILE_TILE: Record<Pile, number> = { fur: 0.25, sherpa: 0.2, suede: 0.3 };

/** A tiling pile: long faux fur in leaning tufts, curly sherpa loops, or brushed microsuede. */
function pileTex(hex: string, kind: Pile, wear: number, seed: number, res: number) {
  return texPair(`pile:${kind}:${hex}:${Math.round(wear * 5)}:${seed % 3}:${res}`, () => {
    const [c, g] = makeCanvas(res);
    const [cb, b] = makeCanvas(res);
    const r = new Rng(seed * 7 + 3 + kind.length);
    /** pixels per millimetre */
    const mm = res / (PILE_TILE[kind] * 1000);
    const lum = luminance(hex);
    const hi = mixHex(hex, '#ffffff', lum > 0.7 ? 0.55 : 0.3);
    const lo = mixHex(hex, '#000000', lum > 0.7 ? (kind === 'sherpa' ? 0.32 : 0.2) : 0.35);
    // the pile's shadowed depths sit a little below the nominal colour; tips and sheen lift it back
    g.fillStyle = mixHex(hex, '#000000', kind === 'fur' ? 0.14 : 0.08);
    g.fillRect(0, 0, res, res);
    b.fillStyle = '#787878';
    b.fillRect(0, 0, res, res);
    g.lineCap = b.lineCap = 'round';
    const TAU = Math.PI * 2;
    if (kind === 'fur') {
      // tufts of long fibres leaning in a direction that turns slowly (periodic over the tile)
      const flow = (x: number, y: number) => 1.1 + 0.7 * Math.sin((x / res) * TAU * 2 + 0.6) * Math.cos((y / res) * TAU) + 0.4 * Math.sin((y / res) * TAU * 3);
      const tufts = 3600;
      for (let i = 0; i < tufts; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const L = r.float(6, 14) * mm;
        const a = flow(x, y) + r.float(-0.35, 0.35);
        const curl = r.float(-0.5, 0.5);
        const shadeT = r.next();
        const fs: [number, number, number, number, number, number, string][] = [];
        for (let f = 0; f < 7; f++) {
          const ox = r.float(-2.2, 2.2) * mm;
          const oy = r.float(-2.2, 2.2) * mm;
          const l = L * r.float(0.7, 1.1);
          const aa = a + r.float(-0.2, 0.2);
          const ex = Math.cos(aa) * l;
          const ey = Math.sin(aa) * l;
          const t = Math.min(1, Math.max(0, shadeT + r.float(-0.25, 0.25)));
          fs.push([ox, oy, ex, ey, -ey * curl * 0.3, ex * curl * 0.3, mixHex(lo, hi, t)]);
        }
        wrap(res, x, y, L + 3 * mm, (X, Y) => {
          // root shadow, then the fibres
          b.fillStyle = 'rgba(40,40,40,0.25)';
          b.beginPath();
          b.arc(X, Y, 2.4 * mm, 0, TAU);
          b.fill();
          for (const [ox, oy, ex, ey, cx, cy, col] of fs) {
            g.strokeStyle = rgba(col, 0.55);
            g.lineWidth = Math.max(1, 0.65 * mm);
            g.beginPath();
            g.moveTo(X + ox, Y + oy);
            g.quadraticCurveTo(X + ox + ex * 0.5 + cx, Y + oy + ey * 0.5 + cy, X + ox + ex, Y + oy + ey);
            g.stroke();
            b.strokeStyle = 'rgba(225,225,225,0.35)';
            b.lineWidth = Math.max(1, 0.75 * mm);
            b.beginPath();
            b.moveTo(X + ox, Y + oy);
            b.quadraticCurveTo(X + ox + ex * 0.5 + cx, Y + oy + ey * 0.5 + cy, X + ox + ex, Y + oy + ey);
            b.stroke();
          }
        });
      }
    } else if (kind === 'sherpa') {
      // dense little curls (a few millimetres across) with dark gaps between them
      for (let i = 0; i < 3800; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        wrap(res, x, y, 2 * mm, (X, Y) => {
          g.fillStyle = rgba(lo, 0.4);
          g.beginPath();
          g.arc(X, Y, 0.8 * mm, 0, TAU);
          g.fill();
          b.fillStyle = 'rgba(20,20,20,0.5)';
          b.beginPath();
          b.arc(X, Y, 0.9 * mm, 0, TAU);
          b.fill();
        });
      }
      for (let i = 0; i < 7000; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const rad = r.float(1.1, 2.5) * mm;
        const a0 = r.float(0, TAU);
        const sweep = r.float(Math.PI * 1.1, TAU);
        const col = r.next() < 0.3 ? mixHex(hex, lo, r.float(0.2, 0.6)) : mixHex(hex, hi, r.float(0.1, 0.9));
        wrap(res, x, y, rad + 2, (X, Y) => {
          g.strokeStyle = rgba(col, 0.7);
          g.lineWidth = Math.max(1, 0.6 * mm);
          g.beginPath();
          g.arc(X, Y, rad, a0, a0 + sweep);
          g.stroke();
          b.strokeStyle = 'rgba(235,235,235,0.55)';
          b.lineWidth = Math.max(1, 0.8 * mm);
          b.beginPath();
          b.arc(X, Y, rad, a0, a0 + sweep);
          b.stroke();
        });
      }
    } else {
      // microsuede: a very fine, even speckle
      const n = Math.round(res * res * 0.09);
      for (let i = 0; i < n; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const light = r.next() < 0.5;
        const sz = Math.max(1, 0.35 * mm);
        g.fillStyle = light ? rgba(hi, 0.1) : rgba(lo, 0.1);
        g.fillRect(x, y, sz, sz);
        b.fillStyle = light ? 'rgba(200,200,200,0.2)' : 'rgba(60,60,60,0.2)';
        b.fillRect(x, y, sz, sz);
      }
    }
    softWear(g, b, res, wear, r);
    if (wear > 0.35 && kind !== 'fur') {
      // pilling: little bobbles a millimetre or two across
      for (let i = 0; i < Math.round(wear * 1400); i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const rad = r.float(0.5, 1.1) * mm;
        g.fillStyle = rgba(hi, 0.2);
        g.beginPath();
        g.arc(x, y, rad, 0, TAU);
        g.fill();
        b.fillStyle = 'rgba(240,240,240,0.5)';
        b.beginPath();
        b.arc(x, y, rad, 0, TAU);
        b.fill();
      }
    }
    return [c, cb];
  });
}

/** Fine linen weave with slubs (lamp shades). */
const LINEN_TILE = 0.05;
function linenTex(hex: string, wear: number, seed: number, res: number): THREE.Texture {
  return cached(`linen:${hex}:${Math.round(wear * 5)}:${seed % 3}:${res}`, () => {
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed + 11);
    const s = res / 512;
    g.fillStyle = hex;
    g.fillRect(0, 0, res, res);
    const lum = luminance(hex);
    const dk = lum > 0.5 ? 0.06 : 0.22;
    const lt = lum > 0.5 ? 0.12 : 0.06;
    const step = Math.max(2, Math.round(4 * s));
    for (let pass = 0; pass < 2; pass++) {
      for (let p = 0; p < res; p += step) {
        // thread, then the shadow between threads
        g.fillStyle = rgba('#ffffff', lt * r.float(0.3, 1));
        if (pass === 0) g.fillRect(0, p, res, step * 0.55);
        else g.fillRect(p, 0, step * 0.55, res);
        g.fillStyle = rgba('#000000', dk * r.float(0.5, 1));
        if (pass === 0) g.fillRect(0, p + step * 0.7, res, step * 0.3);
        else g.fillRect(p + step * 0.7, 0, step * 0.3, res);
        // slubs: short thick bits of the thread
        for (let k = 0; k < 2; k++) {
          if (r.next() > 0.45) continue;
          const at = r.float(0, res);
          const len = r.float(14, 60) * s;
          g.fillStyle = rgba(r.next() < 0.5 ? '#ffffff' : '#000000', r.float(0.05, 0.12));
          if (pass === 0) {
            g.fillRect(at, p - step * 0.15, len, step * 0.85);
            if (at + len > res) g.fillRect(at - res, p - step * 0.15, len, step * 0.85);
          } else {
            g.fillRect(p - step * 0.15, at, step * 0.85, len);
            if (at + len > res) g.fillRect(p - step * 0.15, at - res, step * 0.85, len);
          }
        }
      }
    }
    if (wear > 0.02) {
      // yellowing and water marks
      g.fillStyle = rgba('#c49a52', 0.1 * wear);
      g.fillRect(0, 0, res, res);
      for (let i = 0; i < Math.round(wear * 3); i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const rad = r.float(0.08, 0.2) * res;
        wrap(res, x, y, rad + 4, (X, Y) => {
          g.strokeStyle = rgba('#8a6a3c', 0.25 * wear);
          g.lineWidth = 2.5 * s;
          g.beginPath();
          g.ellipse(X, Y, rad, rad * 0.8, 0.4, 0, Math.PI * 2);
          g.stroke();
          g.fillStyle = rgba('#8a6a3c', 0.06 * wear);
          g.fill();
        });
      }
    }
    return canvasTexture(c, true);
  });
}

/** Reactive ceramic glaze for a lathe (u around, v up the profile): pooling at the foot, speckle, runs. */
function glazeTex(hex: string, seed: number, res: number): THREE.Texture {
  return cached(`glaze:${hex}:${seed % 4}:${res}`, () => {
    const w = res;
    const h = res / 2;
    const [c, g] = makeCanvas(w, h);
    const r = new Rng(seed + 29);
    const lum = luminance(hex);
    g.fillStyle = hex;
    g.fillRect(0, 0, w, h);
    // canvas top = top of the profile (flipY)
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, rgba(mixHex(hex, '#ffffff', 0.3), 0.35));
    grd.addColorStop(0.35, rgba(hex, 0));
    grd.addColorStop(0.8, rgba(hex, 0));
    grd.addColorStop(0.93, rgba(mixHex(hex, '#000000', lum > 0.5 ? 0.25 : 0.4), 0.7));
    grd.addColorStop(1, rgba('#3a2a1c', 0.8));
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // runs of thicker glaze
    for (let i = 0; i < 46; i++) {
      const x = r.float(0, w);
      const y0 = r.float(0, h * 0.25);
      const len = r.float(0.2, 0.65) * h;
      const ww = r.float(3, 9) * (res / 512);
      const col = r.next() < 0.5 ? mixHex(hex, '#000000', 0.2) : mixHex(hex, '#ffffff', 0.25);
      for (const dx of [-w, 0, w]) {
        const lg = g.createLinearGradient(0, y0, 0, y0 + len);
        lg.addColorStop(0, rgba(col, 0));
        lg.addColorStop(0.3, rgba(col, 0.28));
        lg.addColorStop(1, rgba(col, 0));
        g.fillStyle = lg;
        g.beginPath();
        g.ellipse(x + dx, y0 + len / 2, ww, len / 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // iron speckle
    for (let i = 0; i < 900 * (res / 512); i++) {
      g.fillStyle = rgba('#3b2d22', r.float(0.15, 0.5));
      g.beginPath();
      g.arc(r.float(0, w), r.float(0, h), r.float(0.4, 1.4) * (res / 512), 0, Math.PI * 2);
      g.fill();
    }
    const t = canvasTexture(c, true);
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Marble (Carrara or Nero) with branching veins; tiles every MARBLE_TILE metres. */
const MARBLE_TILE = 0.3;
function marbleTex(dark: boolean, seed: number, res: number): THREE.Texture {
  return cached(`marble:${dark}:${seed % 3}:${res}`, () => {
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed + 41);
    const base = dark ? '#1c1c1f' : '#ecebe7';
    const vein = dark ? '#d9d6cf' : '#7d7f86';
    g.fillStyle = base;
    g.fillRect(0, 0, res, res);
    for (let i = 0; i < 30; i++) {
      const x = r.float(0, res);
      const y = r.float(0, res);
      const rad = r.float(0.1, 0.3) * res;
      wrap(res, x, y, rad, (X, Y) => {
        const grd = g.createRadialGradient(X, Y, 0, X, Y, rad);
        grd.addColorStop(0, rgba(dark ? '#34343a' : '#d6d5d0', 0.35));
        grd.addColorStop(1, rgba(base, 0));
        g.fillStyle = grd;
        g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
      });
    }
    g.lineJoin = g.lineCap = 'round';
    const walk = (x: number, y: number, a: number, steps: number, w: number, alpha: number, depth: number) => {
      const pts: P[] = [[x, y]];
      for (let i = 0; i < steps; i++) {
        a += r.float(-0.35, 0.35);
        x += Math.cos(a) * 6 * (res / 512);
        y += Math.sin(a) * 6 * (res / 512);
        pts.push([x, y]);
        if (depth < 2 && r.next() < 0.03) walk(x, y, a + r.float(-1, 1), Math.round(steps * 0.4), w * 0.6, alpha * 0.8, depth + 1);
      }
      for (const dx of [-res, 0, res])
        for (const dy of [-res, 0, res]) {
          for (const [lw, la] of [
            [w * 4, alpha * 0.15],
            [w, alpha],
          ] as const) {
            g.strokeStyle = rgba(vein, la);
            g.lineWidth = lw;
            g.beginPath();
            pts.forEach(([px, py], i) => (i ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)));
            g.stroke();
          }
        }
    };
    for (let i = 0; i < 5; i++) walk(r.float(0, res), r.float(0, res), r.float(-0.6, 0.6) + 0.5, 110, r.float(0.8, 2.2) * (res / 512), r.float(0.35, 0.7), 0);
    return canvasTexture(c, true);
  });
}

/** Woven tape / textilene (cot fabric, mattress gusset mesh). Tiles every `tile` metres. */
function weaveTex(hex: string, kind: 'textilene' | 'airmesh', wear: number, seed: number, res: number) {
  return texPair(`weave:${kind}:${hex}:${Math.round(wear * 5)}:${seed % 3}:${res}`, () => {
    const [c, g] = makeCanvas(res);
    const [cb, b] = makeCanvas(res);
    const r = new Rng(seed + 5);
    const dark = mixHex(hex, '#000000', 0.55);
    const hi = mixHex(hex, '#ffffff', 0.25);
    g.fillStyle = dark;
    g.fillRect(0, 0, res, res);
    b.fillStyle = '#202020';
    b.fillRect(0, 0, res, res);
    if (kind === 'textilene') {
      // over-under basket weave of flat coated threads
      const n = 8;
      const cell = res / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const horiz = (i + j) % 2 === 0;
          const x = i * cell;
          const y = j * cell;
          const grd = horiz ? g.createLinearGradient(0, y, 0, y + cell) : g.createLinearGradient(x, 0, x + cell, 0);
          grd.addColorStop(0, dark);
          grd.addColorStop(0.2, hex);
          grd.addColorStop(0.5, hi);
          grd.addColorStop(0.8, hex);
          grd.addColorStop(1, dark);
          g.fillStyle = grd;
          g.fillRect(x + 1, y + 1, cell - 2, cell - 2);
          const bg = horiz ? b.createLinearGradient(x, 0, x + cell, 0) : b.createLinearGradient(0, y, 0, y + cell);
          bg.addColorStop(0, '#606060');
          bg.addColorStop(0.5, '#e0e0e0');
          bg.addColorStop(1, '#606060');
          b.fillStyle = bg;
          b.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
    } else {
      // 3D air mesh: a honeycomb of raised cells
      g.fillStyle = hex;
      g.fillRect(0, 0, res, res);
      const n = 8;
      const cw = res / n;
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const x = i * cw + (j % 2 ? cw / 2 : 0);
          const y = j * cw;
          for (const [ctx, col] of [
            [g, dark],
            [b, '#141414'],
          ] as const) {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.ellipse(x, y, cw * 0.3, cw * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          b.strokeStyle = '#d8d8d8';
          b.lineWidth = cw * 0.16;
          b.beginPath();
          b.ellipse(x, y, cw * 0.42, cw * 0.36, 0, 0, Math.PI * 2);
          b.stroke();
        }
    }
    softWear(g, null, res, wear, r);
    return [c, cb];
  });
}

/** Quilted top panel for a mattress: diamond stitching with puffed cells (not tiled: one face). */
function quiltTex(hex: string, w: number, d: number, wear: number, seed: number, res: number) {
  const rw = res;
  const rh = Math.max(64, Math.round((res * d) / w / 8) * 8);
  return texPair(`quilt:${hex}:${w.toFixed(2)}:${d.toFixed(2)}:${Math.round(wear * 5)}:${seed % 3}:${res}`, () => {
    const [c, g] = makeCanvas(rw, rh);
    const [cb, b] = makeCanvas(rw, rh);
    const r = new Rng(seed + 17);
    const lum = luminance(hex);
    g.fillStyle = hex;
    g.fillRect(0, 0, rw, rh);
    // knit cover micro texture
    for (let i = 0; i < rw * rh * 0.08; i++) {
      g.fillStyle = r.next() < 0.5 ? rgba('#ffffff', lum > 0.6 ? 0.08 : 0.05) : rgba('#000000', 0.06);
      g.fillRect(r.float(0, rw), r.float(0, rh), 1.5, 1.5);
    }
    b.fillStyle = '#9a9a9a';
    b.fillRect(0, 0, rw, rh);
    const pxPerM = rw / w;
    const cell = 0.11 * pxPerM;
    // puffs: a soft highlight in each diamond cell
    for (let y = -cell; y < rh + cell; y += cell / 2)
      for (let x = -cell + ((Math.round(y / (cell / 2)) % 2) * cell) / 2; x < rw + cell; x += cell) {
        const grd = b.createRadialGradient(x, y, 0, x, y, cell * 0.55);
        grd.addColorStop(0, 'rgba(255,255,255,0.75)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        b.fillStyle = grd;
        b.fillRect(x - cell, y - cell, cell * 2, cell * 2);
        const gg = g.createRadialGradient(x, y, 0, x, y, cell * 0.55);
        gg.addColorStop(0, rgba('#ffffff', lum > 0.6 ? 0.1 : 0.07));
        gg.addColorStop(1, rgba('#ffffff', 0));
        g.fillStyle = gg;
        g.fillRect(x - cell, y - cell, cell * 2, cell * 2);
      }
    // stitch lines (diagonals both ways)
    for (const dir of [1, -1]) {
      for (let k = -rh * 2; k < rw + rh * 2; k += cell) {
        const x0 = k;
        const x1 = k + dir * rh;
        b.strokeStyle = 'rgba(20,20,20,0.85)';
        b.lineWidth = Math.max(2, cell * 0.08);
        b.beginPath();
        b.moveTo(x0, 0);
        b.lineTo(x1, rh);
        b.stroke();
        g.strokeStyle = rgba('#000000', lum > 0.6 ? 0.16 : 0.3);
        g.lineWidth = Math.max(1.5, cell * 0.05);
        g.beginPath();
        g.moveTo(x0, 0);
        g.lineTo(x1, rh);
        g.stroke();
        g.strokeStyle = rgba(mixHex(hex, '#ffffff', 0.5), 0.5);
        g.setLineDash([Math.max(2, cell * 0.05), Math.max(2, cell * 0.04)]);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x0, 0);
        g.lineTo(x1, rh);
        g.stroke();
        g.setLineDash([]);
      }
    }
    if (wear > 0.02) {
      for (let i = 0; i < Math.round(wear * 4); i++) {
        const x = r.float(0, rw);
        const y = r.float(0, rh);
        const rad = r.float(0.06, 0.16) * pxPerM;
        const grd = g.createRadialGradient(x, y, rad * 0.3, x, y, rad);
        grd.addColorStop(0, rgba('#6b5a40', 0.22 * wear));
        grd.addColorStop(1, rgba('#6b5a40', 0));
        g.fillStyle = grd;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // a body-shaped dip where the dog sleeps
      const grd = b.createRadialGradient(rw * 0.45, rh * 0.5, 0, rw * 0.45, rh * 0.5, rw * 0.35);
      grd.addColorStop(0, rgba('#404040', 0.5 * wear));
      grd.addColorStop(1, rgba('#404040', 0));
      b.fillStyle = grd;
      b.fillRect(0, 0, rw, rh);
      g.fillStyle = rgba('#ffffff', 0.06 * wear);
      g.fillRect(0, 0, rw, rh);
    }
    return [c, cb];
  });
}

/* ───────────────────────── geometry helpers ───────────────────────── */

function addMesh(k: Kit, geo: THREE.BufferGeometry, mat: Mat | Mat[], pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent: THREE.Object3D = k.root): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Open centripetal Catmull-Rom through 2D points (keeps both ends). */
function smoothOpen(pts: P[], n: number): P[] {
  const c = new THREE.CatmullRomCurve3(
    pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  return c.getPoints(n).map((v) => [v.x, v.y] as P);
}

/**
 * Lathe (radius, height) with UVs in metres (tile > 0), or the stock 0..1 UVs (tile = 0).
 * Normals face outward when the profile runs bottom to top (three.js uses (dy, -dx)).
 */
function latheM(k: Kit, prof: P[], mat: Mat, tile: number, pos: Vec3 = [0, 0, 0], parent?: THREE.Object3D, seg = k.hq ? 96 : 48): THREE.Mesh {
  const pts = prof.map(([x, y]) => new THREE.Vector2(Math.max(1e-4, x), y));
  const geo = new THREE.LatheGeometry(pts, seg);
  if (tile > 0) {
    const rMax = Math.max(...prof.map((p) => p[0]));
    const around = Math.max(1, Math.round((2 * Math.PI * rMax) / tile));
    const acc = [0];
    for (let j = 1; j < pts.length; j++) acc.push(acc[j - 1] + pts[j].distanceTo(pts[j - 1]));
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i <= seg; i++) for (let j = 0; j < pts.length; j++) uv.setXY(i * pts.length + j, (i / seg) * around, acc[j] / tile);
    uv.needsUpdate = true;
  }
  return addMesh(k, geo, mat, pos, [0, 0, 0], parent);
}

/** Box-project UVs in metres for the given faces of a (rounded) box: 0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z. */
function boxUV(geo: THREE.BufferGeometry, tile: number, faces = [0, 1, 2, 3, 4, 5]) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const idx = geo.index;
  for (const gr of geo.groups) {
    const f = gr.materialIndex ?? 0;
    if (!faces.includes(f)) continue;
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      const v = idx ? idx.getX(i) : i;
      const x = p.getX(v);
      const y = p.getY(v);
      const z = p.getZ(v);
      const [u, w] = f < 2 ? [f === 0 ? -z : z, y] : f < 4 ? [x, f === 2 ? -z : z] : [f === 4 ? x : -x, y];
      uv.setXY(v, u / tile, w / tile);
    }
  }
  uv.needsUpdate = true;
}

/** Rounded box with metric UVs on the chosen faces; `mat` may be one material or six (+x −x +y −y +z −z). */
function boxM(k: Kit, w: number, h: number, d: number, r: number, mat: Mat | Mat[], tile: number, pos: Vec3 = [0, 0, 0], parent?: THREE.Object3D, faces?: number[]): THREE.Mesh {
  const rr = Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const geo = new RoundedBoxGeometry(w, h, d, k.hq ? 5 : 3, rr);
  if (tile > 0) boxUV(geo, tile, faces);
  return addMesh(k, geo, mat, pos, [0, 0, 0], parent);
}

/** Tube along a smooth path with UVs in metres (u along the path, v around). */
function tubeM(k: Kit, pts: Vec3[], r: number, mat: Mat, tile: number, closed = false, parent?: THREE.Object3D, segs?: number): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(...p)),
    closed,
    'centripetal',
  );
  const tub = segs ?? (k.hq ? 120 : 48);
  const rad = k.hq ? 18 : 10;
  const geo = new THREE.TubeGeometry(curve, tub, r, rad, closed);
  if (tile > 0) {
    const len = curve.getLength();
    const around = Math.max(1, Math.round((2 * Math.PI * r) / tile));
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i <= tub; i++) for (let j = 0; j <= rad; j++) uv.setXY(i * (rad + 1) + j, ((i / tub) * len) / tile, (j / rad) * around);
    uv.needsUpdate = true;
  }
  return addMesh(k, geo, mat, [0, 0, 0], [0, 0, 0], parent);
}

/** A (tapered) rod between two points. */
function rod(k: Kit, a: Vec3, b: Vec3, r0: number, r1: number, mat: Mat, parent?: THREE.Object3D, seg = 20): THREE.Mesh {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const m = addMesh(k, new THREE.CylinderGeometry(r1, r0, va.distanceTo(vb), seg), mat, [0, 0, 0], [0, 0, 0], parent);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, vb.clone().sub(va).normalize());
  return m;
}

/** Closed rounded-rectangle path in the XZ plane. */
function roundRectPath(hw: number, hd: number, rc: number, y: number, n = 6): Vec3[] {
  const pts: Vec3[] = [];
  const cs: [number, number, number][] = [
    [hw - rc, hd - rc, 0],
    [-(hw - rc), hd - rc, Math.PI / 2],
    [-(hw - rc), -(hd - rc), Math.PI],
    [hw - rc, -(hd - rc), Math.PI * 1.5],
  ];
  for (const [cx, cz, a0] of cs)
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rc, y, cz + Math.sin(a) * rc]);
    }
  return pts;
}

/** Push vertices out along their normals by f(position) and recompute normals. */
function displace(geo: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number) {
  geo.computeVertexNormals();
  const p = geo.attributes.position as THREE.BufferAttribute;
  const n = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const d = f(x, y, z);
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Woven brand tag sewn into a seam: a little folded loop of ribbon. */
function wovenTag(k: Kit, label: string, pos: Vec3, rotY: number, parent?: THREE.Object3D) {
  const mat = k.memo(`tag:${label}`, () => new THREE.MeshStandardMaterial({ map: labelTexture(label, { bg: '#f7f5ef', fg: '#2c2c30', w: 256, h: 96 }), roughness: 0.8 }));
  const g = k.group(pos, [0, rotY, 0], parent);
  k.box(0.045, 0.02, 0.003, mat, [0, 0, 0.0015], 0.001, [0, 0, 0], g);
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Average the normals of the duplicated seam column of a lathe-like grid (cols × rows vertices, column 0 == column cols-1). */
function weldSeam(geo: THREE.BufferGeometry, rowsPerCol: number, cols: number) {
  const n = geo.attributes.normal as THREE.BufferAttribute;
  const last = (cols - 1) * rowsPerCol;
  for (let j = 0; j < rowsPerCol; j++) {
    const a = j;
    const b = last + j;
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

/* ───────────────────────── pet beds ───────────────────────── */

function pileMat(k: Kit, hex: string, kind: Pile): THREE.MeshPhysicalMaterial {
  return k.memo(`pile:${kind}:${hex}`, () => {
    const { map, bump } = pileTex(hex, kind, k.wear, k.seed, k.hq ? 1024 : 512);
    const lum = luminance(hex);
    return new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map,
      bumpMap: bump,
      bumpScale: kind === 'fur' ? 2.4 : kind === 'sherpa' ? 1.8 : 0.7,
      roughness: kind === 'suede' ? 0.8 : 0.97,
      metalness: 0,
      sheen: kind === 'suede' ? 0.35 : lum > 0.7 ? 0.3 : 0.7,
      sheenRoughness: kind === 'suede' ? 0.45 : 0.6,
      sheenColor: new THREE.Color(mixHex(hex, '#ffffff', kind === 'suede' ? 0.2 : 0.45)),
    });
  });
}

/** A pile-covered sphere with UVs in metres. */
function sphereM(k: Kit, r: number, mat: Mat, tile: number, pos: Vec3, scale: Vec3, parent?: THREE.Object3D): THREE.Mesh {
  const geo = new THREE.SphereGeometry(r, k.hq ? 40 : 20, k.hq ? 28 : 14);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const su = Math.max(1, Math.round((2 * Math.PI * r) / tile));
  const sv = (Math.PI * r) / tile;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  const m = addMesh(k, geo, mat, pos, [0, 0, 0], parent);
  m.scale.set(...scale);
  return m;
}

/** Calming donut bed: a shaggy faux-fur ring with a sunken cushion. */
function donutBed(c: BuildCtx, R: number, H: number) {
  const { k, rc } = c;
  const fur = pileMat(k, rc.primary, 'fur');
  const hc = H * 0.4;
  const prof = smoothOpen(
    [
      [0, hc],
      [R * 0.3, hc * 0.99],
      [R * 0.5, hc * 0.93],
      [R * 0.6, hc * 0.8],
      [R * 0.64, H * 0.6],
      [R * 0.68, H * 0.87],
      [R * 0.79, H],
      [R * 0.91, H * 0.9],
      [R * 0.99, H * 0.6],
      [R, H * 0.3],
      [R * 0.95, H * 0.06],
      [R * 0.85, 0.003],
      [R * 0.4, 0],
      [0, 0],
    ],
    k.hq ? 110 : 60,
  ).reverse();
  const seg = k.hq ? 144 : 72;
  const m = latheM(k, prof, fur, PILE_TILE.fur, [0, 0, 0], undefined, seg);
  // lumpy, overstuffed rim and a softly dimpled cushion
  const ph = (k.seed % 17) * 0.37;
  displace(m.geometry, (x, y, z) => {
    const r = Math.hypot(x, z);
    const a = Math.atan2(x, z);
    const rim = smoothstep(R * 0.55, R * 0.72, r) * smoothstep(0.005, H * 0.45, y);
    const cushion = (1 - smoothstep(R * 0.5, R * 0.62, r)) * 0.35;
    return (rim + cushion) * H * 0.04 * (0.6 * Math.sin(a * 7 + ph + y * 25) + 0.4 * Math.sin(a * 19 + ph * 2.3 + r * 30));
  });
  weldSeam(m.geometry, prof.length, seg + 1);
  // a woven tag sewn into the outer seam
  const ta = 0.55;
  wovenTag(k, rc.label, [Math.sin(ta) * R * 1.005, H * 0.32, Math.cos(ta) * R * 1.005], ta);
}

/** Orthopedic bolster bed: a foam base, a sherpa sleeping pad and a U-shaped bolster. */
function bolsterBed(c: BuildCtx, W: number, H: number, D: number) {
  const { k, rc } = c;
  const suede = pileMat(k, rc.primary, 'suede');
  const sherpa = pileMat(k, mixHex(rc.primary, '#f3ede2', 0.65), 'sherpa');
  const piping = k.fabric(mixHex(rc.primary, '#000000', 0.32), 'canvas');
  const hb = H * 0.36;
  const br = Math.min(H * 0.32, W * 0.13, D * 0.16);
  const rr = hb * 0.35;
  boxM(k, W, hb, D, rr, suede, PILE_TILE.suede, [0, hb / 2, 0]);
  // piping along the top and bottom edges of the base
  const off = rr * (1 - Math.SQRT1_2);
  for (const y of [hb - off, off]) tubeM(k, roundRectPath(W / 2 - off, D / 2 - off, rr * Math.SQRT1_2 + 0.002, y, 6), 0.0035, piping, 0.05, true);
  // sleeping pad between the bolsters
  const cw = W - br * 3.6;
  const cd = D - br * 1.9;
  const ch = H * 0.2;
  boxM(k, cw, ch, cd, ch * 0.45, sherpa, PILE_TILE.sherpa, [0, hb + ch * 0.32, D / 2 - cd / 2 - br * 0.12]);
  // bolster: one stuffed tube round the back and both sides, slightly squashed
  const g = k.group([0, hb + br * 0.8, 0]);
  g.scale.y = 0.9;
  const xL = -W / 2 + br * 1.02;
  const zB = -D / 2 + br * 1.02;
  const zF = D / 2 - br * 0.95;
  const cr = br * 1.25;
  const pts: Vec3[] = [
    [xL, 0, zF],
    [xL, 0, (zF + zB + cr) / 2],
  ];
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * (Math.PI / 2);
    pts.push([xL + cr + Math.cos(a) * cr, 0, zB + cr + Math.sin(a) * cr]);
  }
  pts.push([0, 0, zB]);
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * 1.5 + (i / 6) * (Math.PI / 2);
    pts.push([-xL - cr + Math.cos(a) * cr, 0, zB + cr + Math.sin(a) * cr]);
  }
  pts.push([-xL, 0, (zF + zB + cr) / 2], [-xL, 0, zF]);
  tubeM(k, pts, br, suede, PILE_TILE.suede, false, g, k.hq ? 160 : 64);
  for (const x of [xL, -xL]) sphereM(k, br, suede, PILE_TILE.suede, [x, 0, zF], [1, 1, 0.5], g);
  // a seam where the bolster meets the base
  tubeM(
    k,
    pts.map(([x, , z]) => [x, -br * 0.93, z] as Vec3),
    0.003,
    piping,
    0.05,
    false,
    g,
    64,
  );
  wovenTag(k, rc.label, [W / 2 + 0.001, hb * 0.5, D * 0.22], Math.PI / 2);
}

/** Hooded cave bed: a suede dome with an arched doorway, sherpa lining and cushion. */
function caveBed(c: BuildCtx, W: number, H: number, D: number) {
  const { k, rc } = c;
  const R = Math.min(W, D) / 2;
  const Hd = Math.max(H * 1.7, R * 1.15);
  const outerMat = pileMat(k, rc.primary, 'suede');
  const lining = mixHex(rc.primary, '#f3ede2', 0.72);
  const liningMat = pileMat(k, lining, 'sherpa');
  const th = Math.max(0.014, R * 0.07);
  const NC = k.hq ? 120 : 64;
  const NR = k.hq ? 48 : 26;
  // doorway: straight jambs, elliptical head
  const a = R * 0.5;
  const y0 = Hd * 0.15;
  const yr = Hd * 0.4;
  const yTop = Hd * 0.72;
  const archTop = (x: number) => yr + (yTop - yr) * Math.sqrt(Math.max(0, 1 - (x / a) ** 2));
  const inDoor = (x: number, y: number, z: number) => z > 0 && Math.abs(x) < a && y > y0 && y < archTop(x);
  const prof = (t: number, inset: number): P => {
    const phi = (t * Math.PI) / 2;
    return [(R - inset) * Math.pow(Math.cos(phi), 0.7), (Hd - inset) * Math.sin(phi)];
  };
  const shell = (inset: number, mat: Mat, inward: boolean, tile: number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const around = Math.max(1, Math.round((2 * Math.PI * R) / tile));
    let arc = 0;
    let prev = prof(0, inset);
    for (let j = 0; j <= NR; j++) {
      const p = prof(j / NR, inset);
      arc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      prev = p;
      for (let i = 0; i <= NC; i++) {
        const th2 = (i / NC) * Math.PI * 2;
        pos.push(p[0] * Math.sin(th2), p[1], p[0] * Math.cos(th2));
        uv.push((i / NC) * around, arc / tile);
      }
    }
    const idx: number[] = [];
    const V = (i: number, j: number) => j * (NC + 1) + i;
    for (let j = 0; j < NR; j++)
      for (let i = 0; i < NC; i++) {
        const q = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)];
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (const v of q) {
          cx += pos[v * 3] / 4;
          cy += pos[v * 3 + 1] / 4;
          cz += pos[v * 3 + 2] / 4;
        }
        if (inDoor(cx, cy, cz)) continue;
        if (inward) idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        else idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // weld the seam column and point the pole straight up / down
    const n = geo.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j <= NR; j++) {
      const A = V(0, j);
      const B = V(NC, j);
      const v = new THREE.Vector3(n.getX(A) + n.getX(B), n.getY(A) + n.getY(B), n.getZ(A) + n.getZ(B)).normalize();
      n.setXYZ(A, v.x, v.y, v.z);
      n.setXYZ(B, v.x, v.y, v.z);
    }
    for (let i = 0; i <= NC; i++) n.setXYZ(V(i, NR), 0, inward ? -1 : 1, 0);
    return addMesh(k, geo, mat, [0, 0, 0]);
  };
  shell(0, outerMat, false, PILE_TILE.suede);
  shell(th, liningMat, true, PILE_TILE.sherpa);
  // a rolled sherpa rim round the doorway, on the middle of the wall
  const surfZ = (x: number, y: number) => {
    const inset = th / 2;
    const phi = Math.asin(Math.min(1, y / (Hd - inset)));
    const rr = (R - inset) * Math.pow(Math.cos(phi), 0.7);
    return Math.sqrt(Math.max(0, rr * rr - x * x));
  };
  const door: P[] = [];
  for (let i = 0; i <= 8; i++) door.push([-a + (2 * a * i) / 8, y0]);
  for (let i = 1; i <= 4; i++) door.push([a, y0 + ((yr - y0) * i) / 4]);
  for (let i = 1; i < 18; i++) {
    const t = (i / 18) * Math.PI;
    door.push([a * Math.cos(t), yr + (yTop - yr) * Math.sin(t)]);
  }
  for (let i = 0; i < 4; i++) door.push([-a, yr - ((yr - y0) * i) / 4]);
  tubeM(
    k,
    door.map(([x, y]) => [x, y, surfZ(x, y)] as Vec3),
    Math.max(th * 0.85, 0.018),
    liningMat,
    PILE_TILE.sherpa,
    true,
  );
  // the cushion inside, peeking over the doorstep
  const rC = R - th * 1.3;
  const hc = y0 * 1.12;
  latheM(
    k,
    smoothOpen(
      [
        [0, hc],
        [rC * 0.7, hc * 0.97],
        [rC * 0.95, hc * 0.72],
        [rC, hc * 0.42],
        [rC * 0.96, 0.004],
        [rC * 0.6, 0],
        [0, 0],
      ],
      40,
    ).reverse(),
    liningMat,
    PILE_TILE.sherpa,
    [0, 0.001, 0],
  );
  const ta = 0.9;
  wovenTag(k, rc.label, [Math.sin(ta) * (R + 0.001), Hd * 0.1, Math.cos(ta) * (R + 0.001)], ta);
}

/** Memory-foam mattress: quilted top panel, air-mesh gusset, piping, zip and label. */
function mattressBed(c: BuildCtx, W: number, H: number, D: number) {
  const { k, rc } = c;
  const hM = H * 0.78;
  const top = quiltTex(rc.primary, W, D, k.wear, k.seed, k.hq ? 1024 : 512);
  const topMat = k.memo(
    'mattress:top',
    () =>
      new THREE.MeshPhysicalMaterial({
        map: top.map,
        bumpMap: top.bump,
        bumpScale: 3,
        roughness: 0.9,
        sheen: 0.5,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(mixHex(rc.primary, '#ffffff', 0.5)),
      }),
  );
  const gusHex = mixHex('#7d8188', rc.primary, 0.3);
  const gus = weaveTex(gusHex, 'airmesh', k.wear, k.seed, k.hq ? 256 : 128);
  const gusMat = k.memo('mattress:gusset', () => new THREE.MeshStandardMaterial({ map: gus.map, bumpMap: gus.bump, bumpScale: 1.5, roughness: 0.9 }));
  const bottom = k.rubber('#2a2b2e', 0.9);
  const rr = hM * 0.3;
  const m = boxM(k, W, hM, D, rr, [gusMat, gusMat, topMat, bottom, gusMat, gusMat], 0.035, [0, hM / 2, 0], undefined, [0, 1, 4, 5]);
  // the top face shows the whole quilt panel once
  const geo = m.geometry;
  const p = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const g2 = geo.groups.find((g) => g.materialIndex === 2);
  if (g2) {
    for (let i = g2.start; i < g2.start + g2.count; i++) {
      const v = geo.index ? geo.index.getX(i) : i;
      uv.setXY(v, p.getX(v) / W + 0.5, 0.5 - p.getZ(v) / D);
    }
    uv.needsUpdate = true;
  }
  const piping = k.fabric(mixHex(rc.primary, '#000000', 0.35), 'canvas');
  const off = rr * (1 - Math.SQRT1_2);
  for (const y of [hM - off, off]) tubeM(k, roundRectPath(W / 2 - off, D / 2 - off, rr * Math.SQRT1_2 + 0.002, y, 6), 0.004, piping, 0.05, true);
  // zip along the right side
  k.box(0.003, 0.012, D * 0.8, k.plastic('#1b1b1d', 0.5), [W / 2 + 0.0012, hM * 0.42, 0], 0.001);
  const pull = k.part(k.group([W / 2 + 0.004, hM * 0.42, D * 0.4]));
  k.box(0.004, 0.018, 0.01, k.metal('#9a9da3', 0.35), [0, -0.006, 0], 0.002, [0, 0, 0], pull);
  // woven label on the front gusset
  k.plane(0.11, 0.036, k.printed(rc.label, { bg: '#f6f4ee', fg: '#2a2a2e', w: 320, h: 104 }), [0, hM * 0.5, D / 2 + 0.0015]);
}

/** Elevated cot: powder-coated frame with corner elbows and legs, sagging textilene sleeved over the rails. */
function cotBed(c: BuildCtx, W: number, H: number, D: number) {
  const { k, rc } = c;
  const hf = H * 0.78;
  const fr = Math.max(0.009, Math.min(W, D) * 0.016);
  const frame = k.plastic('#2f3135', 0.45, { clearcoat: 0.4 });
  const plastic = k.plastic('#1f2023', 0.6);
  const hw = W / 2 - fr * 2;
  const hd = D / 2 - fr * 2;
  const cr = Math.min(W, D) * 0.085;
  tubeM(k, roundRectPath(hw, hd, cr, hf, 8), fr, frame, 0, true);
  const tx = weaveTex(rc.primary, 'textilene', k.wear, k.seed, k.hq ? 256 : 128);
  const TT = 0.05;
  const cloth = k.memo('cot:cloth', () => new THREE.MeshStandardMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale: 1.2, roughness: 0.7, side: THREE.DoubleSide }));
  // sleeves over the straight rails
  const sr = fr * 1.7;
  tubeM(
    k,
    [
      [hw - cr, hf, hd],
      [-(hw - cr), hf, hd],
    ],
    sr,
    cloth,
    TT,
    false,
    undefined,
    8,
  );
  tubeM(
    k,
    [
      [-(hw - cr), hf, -hd],
      [hw - cr, hf, -hd],
    ],
    sr,
    cloth,
    TT,
    false,
    undefined,
    8,
  );
  tubeM(
    k,
    [
      [hw, hf, -(hd - cr)],
      [hw, hf, hd - cr],
    ],
    sr,
    cloth,
    TT,
    false,
    undefined,
    8,
  );
  tubeM(
    k,
    [
      [-hw, hf, hd - cr],
      [-hw, hf, -(hd - cr)],
    ],
    sr,
    cloth,
    TT,
    false,
    undefined,
    8,
  );
  // the bed itself: a sagging panel tucked into the sleeves, its corners following the rounded frame
  const n = k.hq ? 36 : 20;
  const geo = new THREE.PlaneGeometry(hw * 2, hd * 2, n, n);
  geo.rotateX(-Math.PI / 2);
  const sag = Math.min(W, D) * 0.03;
  const p = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let z = p.getZ(i);
    const cx = Math.sign(x) * (hw - cr);
    const cz = Math.sign(z) * (hd - cr);
    if (Math.abs(x) > hw - cr && Math.abs(z) > hd - cr) {
      const dx = x - cx;
      const dz = z - cz;
      const l = Math.hypot(dx, dz);
      if (l > cr) {
        x = cx + (dx / l) * cr;
        z = cz + (dz / l) * cr;
      }
    }
    const u = x / hw;
    const w = z / hd;
    p.setXYZ(i, x, hf + fr * 0.3 - sag * (1 - u * u) * (1 - w * w), z);
    uv.setXY(i, x / TT, z / TT);
  }
  geo.computeVertexNormals();
  addMesh(k, geo, cloth);
  // corner elbows, legs and feet
  for (let i = 0; i < 4; i++) {
    const sx = i === 0 || i === 3 ? 1 : -1;
    const sz = i < 2 ? 1 : -1;
    const ccx = sx * (hw - cr);
    const ccz = sz * (hd - cr);
    const g = k.group([ccx, hf, ccz], [0, -i * (Math.PI / 2), 0]);
    k.torus(cr, fr * 1.9, plastic, [0, 0, 0], [Math.PI / 2, 0, 0], Math.PI / 2, g);
    const am = i * (Math.PI / 2) + Math.PI / 4;
    const lx = ccx + Math.cos(am) * cr;
    const lz = ccz + Math.sin(am) * cr;
    rod(k, [lx, 0.014, lz], [lx, hf, lz], fr * 0.95, fr * 0.95, frame);
    k.cyl(fr * 1.7, fr * 1.9, 0.014, k.rubber('#3a3b3e', 0.9), [lx, 0.007, lz], [0, 0, 0], 20);
  }
  wovenTag(k, rc.label, [W * 0.18, hf - sr * 0.2, hd + sr + 0.0008], 0);
}

export function petbed(c: BuildCtx) {
  const { W, H, D, rc } = c;
  switch (rc.shape) {
    case 'cot':
      return cotBed(c, W, H, D);
    case 'cave':
      return caveBed(c, W, H, D);
    case 'mattress':
      return mattressBed(c, W, H, D);
    case 'bolster':
      return bolsterBed(c, W, H, D);
    default:
      return donutBed(c, Math.min(W, D) / 2, H);
  }
}

/* ───────────────────────── lamps ───────────────────────── */

interface LampKit {
  k: Kit;
  lit: boolean;
  fin: string;
  /** stems, arms and bases in the variant's finish */
  body: Mat;
  /** brass (or chrome) hardware */
  accent: Mat;
  /** a glossy surface in the finish colour (domes, glazed bases) */
  gloss: Mat;
  finHex: string;
  linen: string;
  wood: boolean;
  metal: boolean;
  cord: Mat;
}

const FIN_HEX: Record<string, string> = { Brass: '#c9a14a', Chrome: '#e4e7eb', Black: '#1d1e21', White: '#f1f0eb', Sage: '#9aae92', Walnut: '#6b4529' };
const FIN_LINEN: Record<string, string> = { Brass: '#ede4cf', Chrome: '#e0dfda', Black: '#26262a', White: '#efebe2', Sage: '#c7d1bf', Walnut: '#d8c8ac' };

function lampKit(c: BuildCtx): LampKit {
  const { k, item } = c;
  const fin = item.variant.find(([a]) => a === 'Finish')?.[1] ?? 'Brass';
  const finHex = FIN_HEX[fin] ?? FIN_HEX.Brass;
  const brass = k.metal('#c9a14a', 0.26);
  const chrome = k.metal('#e4e7eb', 0.06);
  const metal = fin === 'Brass' || fin === 'Chrome';
  const wood = fin === 'Walnut';
  const body: Mat = fin === 'Brass' ? brass : fin === 'Chrome' ? chrome : wood ? k.wood(finHex, 0.45) : k.plastic(finHex, fin === 'Black' ? 0.48 : 0.38, { clearcoat: 0.3 });
  const gloss: Mat = metal || wood ? body : k.plastic(finHex, 0.2, { clearcoat: 1 });
  return {
    k,
    lit: c.screenOn && c.pose === 'display',
    fin,
    body,
    accent: fin === 'Chrome' ? chrome : brass,
    gloss,
    finHex,
    linen: FIN_LINEN[fin] ?? FIN_LINEN.Brass,
    wood,
    metal,
    cord: k.rubber('#1c1c1e', 0.6),
  };
}

function glowMat(L: LampKit, hex = '#ffe7b8', strength = 2.2): THREE.MeshStandardMaterial {
  return L.k.memo(
    `glow:${hex}:${strength}:${L.lit}`,
    () => new THREE.MeshStandardMaterial({ color: L.lit ? '#fffaf0' : '#ecece8', emissive: L.lit ? hex : '#000000', emissiveIntensity: L.lit ? strength : 0, roughness: 0.25 }),
  );
}

/** The inside of a shade or dome: bright and warm when the lamp is on. */
function innerGlow(L: LampKit, hex = '#f6f2ea'): THREE.MeshStandardMaterial {
  return L.k.memo(
    `inner:${hex}:${L.lit}`,
    () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, emissive: L.lit ? '#ffe2b0' : '#000000', emissiveIntensity: L.lit ? 0.55 : 0, side: THREE.DoubleSide }),
  );
}

/** A frosted A19 bulb with its screw base; `down` hangs it from a pendant socket. */
function bulb(L: LampKit, pos: Vec3, r: number, down = false, parent?: THREE.Object3D) {
  const { k } = L;
  k.sphere(r, glowMat(L), pos, [1, 1.12, 1], parent);
  const s = down ? 1 : -1;
  k.cyl(r * 0.52, r * 0.6, r * 0.9, k.metal('#c9ccd1', 0.35), [pos[0], pos[1] + s * r * 1.25, pos[2]], [0, 0, 0], 20, parent);
}

/** Linen drum / empire shade: outer cloth, glowing lining, bound edges, back seam and a wire spider. */
function fabricShade(L: LampKit, o: { rTop: number; rBot: number; h: number; y: number; parent?: THREE.Object3D }) {
  const { k, lit } = L;
  const map = linenTex(L.linen, k.wear, k.seed, k.hq ? 512 : 256);
  const dark = luminance(L.linen) < 0.3;
  const outer = k.memo(
    `shade:o:${L.linen}:${lit}`,
    () => new THREE.MeshStandardMaterial({ map, roughness: 0.93, emissive: lit && !dark ? '#ffe2b0' : '#000000', emissiveMap: map, emissiveIntensity: lit && !dark ? 0.14 : 0 }),
  );
  const inner = k.memo(`shade:i:${L.linen}:${lit}`, () =>
    dark
      ? new THREE.MeshStandardMaterial({ color: '#d9b46a', metalness: 0.85, roughness: 0.3, emissive: lit ? '#ffcf7a' : '#000000', emissiveIntensity: lit ? 0.35 : 0, side: THREE.BackSide })
      : new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: lit ? '#ffe9c4' : '#000000', emissiveIntensity: lit ? 0.6 : 0, side: THREE.BackSide }),
  );
  const prof: P[] = [
    [o.rBot, 0],
    [(o.rBot + o.rTop) / 2, o.h / 2],
    [o.rTop, o.h],
  ];
  latheM(k, prof, outer, LINEN_TILE, [0, o.y, 0], o.parent);
  latheM(
    k,
    prof.map(([r, y]) => [r - 0.0015, y] as P),
    inner,
    LINEN_TILE,
    [0, o.y, 0],
    o.parent,
  );
  const trim = k.memo(`shade:t:${L.linen}`, () => new THREE.MeshStandardMaterial({ color: dark ? '#141416' : mixHex(L.linen, '#000000', 0.12), roughness: 0.85 }));
  for (const [rr, yy] of [
    [o.rBot, o.y],
    [o.rTop, o.y + o.h],
  ])
    k.torus(rr - 0.0007, 0.0024, trim, [0, yy, 0], [Math.PI / 2, 0, 0], Math.PI * 2, o.parent);
  rod(k, [0, o.y + 0.002, -o.rBot - 0.0004], [0, o.y + o.h - 0.002, -o.rTop - 0.0004], 0.0011, 0.0011, trim, o.parent, 6);
  const wire = k.metal('#b8b9bd', 0.4);
  const yt = o.y + o.h - 0.004;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    rod(k, [Math.sin(a) * (o.rTop - 0.003), yt, Math.cos(a) * (o.rTop - 0.003)], [Math.sin(a) * 0.012, yt + 0.006, Math.cos(a) * 0.012], 0.001, 0.001, wire, o.parent, 6);
  }
  k.cyl(0.013, 0.013, 0.002, wire, [0, yt + 0.006, 0], [0, 0, 0], 20, o.parent);
}

/** Power cord: follows `lead`, drops to the floor and trails off in a lazy S to a plug. */
function cord(L: LampKit, lead: Vec3[], dir: number, len: number, inlineSwitch = false) {
  const { k } = L;
  const pts: Vec3[] = [...lead];
  const [x0, , z0] = lead[lead.length - 1];
  const dx = Math.sin(dir);
  const dz = Math.cos(dir);
  pts.push([x0 + dx * 0.025, 0.0032, z0 + dz * 0.025]);
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    const side = Math.sin(t * Math.PI * 1.4) * len * 0.16;
    pts.push([x0 + dx * len * t + dz * side, 0.0032, z0 + dz * len * t - dx * side]);
  }
  tubeM(k, pts, 0.0028, L.cord, 0, false, undefined, 90);
  const end = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const g = k.group([end[0], 0.009, end[2]], [0, Math.atan2(end[0] - prev[0], end[2] - prev[2]), 0]);
  k.box(0.02, 0.016, 0.028, L.cord, [0, 0, 0.011], 0.004, [0, 0, 0], g);
  for (const s of [-1, 1]) k.box(0.0018, 0.008, 0.016, k.metal('#c9ccd1', 0.3), [s * 0.0045, 0, 0.032], 0, [0, 0, 0], g);
  if (inlineSwitch) {
    const m = pts[lead.length + 2];
    const q = pts[lead.length + 3];
    k.box(0.017, 0.012, 0.04, L.cord, [m[0], 0.0072, m[2]], 0.005, [0, Math.atan2(q[0] - m[0], q[2] - m[2]), 0]);
  }
}

/** Glazed ceramic (or turned wood / metal) base with harp, finial and linen empire shade. */
function tableLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const yb = H * 0.5;
  const wb = W * 0.34;
  const ceramic = !L.metal && !L.wood;
  const baseMat: Mat = ceramic
    ? k.memo('lamp:glaze', () => new THREE.MeshPhysicalMaterial({ map: glazeTex(L.finHex, k.seed, k.hq ? 512 : 256), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }))
    : L.body;
  const plinthH = H * 0.03;
  k.cyl(wb * 0.72, wb * 0.76, plinthH, L.wood ? L.accent : ceramic ? L.accent : k.wood('#4a3020', 0.4), [0, plinthH / 2, 0], [0, 0, 0], 48);
  const prof = smoothOpen(
    [
      [0, 0],
      [wb * 0.6, 0],
      [wb * 0.64, 0.006],
      [wb * 0.88, yb * 0.2],
      [wb, yb * 0.45],
      [wb * 0.9, yb * 0.7],
      [wb * 0.6, yb * 0.88],
      [wb * 0.3, yb * 0.97],
      [wb * 0.28, yb],
      [0, yb],
    ],
    60,
  );
  latheM(k, prof, baseMat, 0, [0, plinthH, 0]);
  const y1 = plinthH + yb;
  k.cyl(0.012, 0.017, H * 0.035, L.accent, [0, y1 + H * 0.0175, 0], [0, 0, 0], 24);
  const ys = y1 + H * 0.035;
  rod(k, [-0.034, ys + 0.004, 0], [0.034, ys + 0.004, 0], 0.0022, 0.0022, L.accent, undefined, 10);
  k.cyl(0.0155, 0.0155, H * 0.07, L.accent, [0, ys + H * 0.035, 0], [0, 0, 0], 24);
  k.part(k.cyl(0.003, 0.003, 0.012, L.accent, [0.02, ys + H * 0.05, 0], [0, 0, Math.PI / 2], 12));
  bulb(L, [0, ys + H * 0.07 + W * 0.085, 0], W * 0.07);
  const hs = H * 0.34;
  const shadeY = H * 0.98 - hs;
  const top = shadeY + hs;
  tubeM(
    k,
    [
      [-0.034, ys + 0.004, 0],
      [-0.05, ys + (top - ys) * 0.45, 0],
      [-0.03, top - 0.012, 0],
      [0, top, 0],
      [0.03, top - 0.012, 0],
      [0.05, ys + (top - ys) * 0.45, 0],
      [0.034, ys + 0.004, 0],
    ],
    0.0018,
    L.accent,
    0,
    false,
    undefined,
    60,
  );
  fabricShade(L, { rTop: W * 0.37, rBot: W * 0.5, h: hs, y: shadeY });
  k.part(k.sphere(0.011, L.accent, [0, top + 0.013, 0]));
  k.cyl(0.004, 0.006, 0.008, L.accent, [0, top + 0.004, 0], [0, 0, 0], 12);
  cord(L, [[-wb * 0.15, plinthH * 0.5, -wb * 0.7]], Math.PI * 0.8, W * 0.75, true);
}

/** Mid-century mushroom lamp: a glossy dome over an opal diffuser, slim stem, weighted base. */
function mushroomLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const rD = W * 0.5;
  const hD = H * 0.42;
  const domeY = H - hD;
  const outer = smoothOpen(
    [
      [0, hD],
      [rD * 0.55, hD * 0.94],
      [rD * 0.86, hD * 0.66],
      [rD * 0.99, hD * 0.25],
      [rD, 0],
    ],
    40,
  );
  latheM(k, outer.slice().reverse(), L.gloss, 0, [0, domeY, 0]);
  latheM(
    k,
    outer.map(([r, y]) => [Math.max(1e-4, r - 0.003), Math.max(0, y - 0.003)] as P),
    innerGlow(L),
    0,
    [0, domeY, 0],
  );
  k.torus(rD - 0.0015, 0.0016, L.gloss, [0, domeY, 0], [Math.PI / 2, 0, 0]);
  k.sphere(rD * 0.62, glowMat(L, '#fff0d0', 1.3), [0, domeY + 0.004, 0], [1, 0.42, 1]);
  const baseH = H * 0.055;
  const rB = rD * 0.6;
  latheM(
    k,
    [
      [0, 0],
      [rB, 0],
      [rB + 0.003, baseH * 0.4],
      [rB, baseH],
      [rB * 0.3, baseH * 1.12],
      [0, baseH * 1.12],
    ],
    L.gloss,
    0,
  );
  rod(k, [0, baseH, 0], [0, domeY + hD * 0.6, 0], 0.012, 0.009, L.wood ? L.accent : L.gloss);
  k.part(k.cyl(0.009, 0.009, 0.006, L.accent, [rB * 0.55, baseH * 1.05, rB * 0.35], [0, 0, 0], 20));
  cord(L, [[0, baseH * 0.4, -rB * 0.85]], Math.PI * 0.8, W * 0.7);
}

/** Marble (or walnut) block base. */
function heavyBase(L: LampKit, w: number, h: number, d: number) {
  const { k } = L;
  const marble = k.memo(
    `marble:${L.fin}`,
    () => new THREE.MeshPhysicalMaterial({ map: marbleTex(L.fin === 'Black', k.seed, k.hq ? 512 : 256), roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
  );
  boxM(k, w, h, d, h * 0.22, L.wood ? L.body : marble, L.wood ? 0 : MARBLE_TILE, [0, h / 2, 0]);
}

/** Arc floor lamp: marble block, a sweeping arc and a dome shade hanging at its end. */
function arcLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const Ht = H * 2.3;
  if (c.pose === 'packed') return packedFloorLamp(c, L, 'arc');
  const reach = Ht * 0.58;
  const rB = W * 0.4;
  const hB = Ht * 0.04;
  heavyBase(L, rB * 2, hB, rB * 2);
  const stem = L.wood ? L.accent : L.body;
  k.cyl(0.02, 0.024, 0.022, L.accent, [0, hB + 0.011, 0], [0, 0, 0], 24);
  const tubeR = 0.009;
  const end: Vec3 = [reach, Ht * 0.8, 0];
  tubeM(
    k,
    [[0, hB + 0.02, 0], [0, Ht * 0.4, 0], [0, Ht * 0.7, 0], [reach * 0.12, Ht * 0.9, 0], [reach * 0.42, Ht * 0.99, 0], [reach * 0.76, Ht * 0.96, 0], [reach * 0.95, Ht * 0.87, 0], end],
    tubeR,
    stem,
    0,
    false,
    undefined,
    160,
  );
  k.cyl(tubeR * 1.7, tubeR * 1.7, 0.032, L.accent, [0, Ht * 0.45, 0], [0, 0, 0], 20);
  const rs = Math.max(W * 0.45, Ht * 0.16);
  const hs = rs * 0.78;
  const sy = end[1] - 0.014 - hs;
  const shadeMat = L.wood ? L.accent : L.gloss;
  const prof = smoothOpen(
    [
      [0.014, hs],
      [rs * 0.5, hs * 0.92],
      [rs * 0.85, hs * 0.6],
      [rs, hs * 0.12],
      [rs, 0],
    ],
    40,
  );
  latheM(k, [[1e-4, hs + 0.014] as P, [0.014, hs + 0.014] as P, ...prof].reverse(), shadeMat, 0, [reach, sy, 0]);
  latheM(
    k,
    prof.map(([r, y]) => [Math.max(1e-4, r - 0.002), y] as P),
    innerGlow(L),
    0,
    [reach, sy, 0],
  );
  k.torus(rs, 0.0028, shadeMat, [reach, sy, 0], [Math.PI / 2, 0, 0]);
  bulb(L, [reach, sy + hs * 0.38, 0], rs * 0.22, true);
  cord(L, [[-rB * 0.5, hB * 0.4, -rB * 1.0]], Math.PI * 0.85, W * 0.9, true);
}

/** Tripod floor lamp: three splayed legs into a hub, linen drum shade. */
function tripodLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const Ht = H * 2.3;
  if (c.pose === 'packed') return packedFloorLamp(c, L, 'tripod');
  const yh = Ht * 0.7;
  const rl = W * 0.64;
  const feet: Vec3[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.25;
    const foot: Vec3 = [Math.sin(a) * rl, 0.012, Math.cos(a) * rl];
    feet.push(foot);
    rod(k, foot, [Math.sin(a) * 0.016, yh, Math.cos(a) * 0.016], 0.013, 0.009, L.body);
    k.cyl(0.0138, 0.0132, 0.02, L.accent, [foot[0], 0.022, foot[2]], [0, 0, 0], 16);
    k.cyl(0.0128, 0.0128, 0.012, k.rubber('#2a2a2c', 0.9), [foot[0], 0.006, foot[2]], [0, 0, 0], 16);
  }
  k.cyl(0.024, 0.024, 0.05, L.accent, [0, yh, 0], [0, 0, 0], 24);
  rod(k, [0, yh + 0.02, 0], [0, yh + 0.07, 0], 0.008, 0.008, L.accent, undefined, 16);
  k.cyl(0.0155, 0.0155, 0.04, L.accent, [0, yh + 0.09, 0], [0, 0, 0], 20);
  const hs = Ht * 0.21;
  const shadeY = yh - hs * 0.22;
  bulb(L, [0, yh + 0.11 + W * 0.07, 0], W * 0.07);
  fabricShade(L, { rTop: W * 0.5, rBot: W * 0.55, h: hs, y: shadeY });
  // cord down the back leg
  const back = feet[1];
  const lead: Vec3[] = [0.05, 0.35, 0.65, 0.97].map((t) => [back[0] * t + 0.012, yh + (0.02 - yh) * t, back[2] * t] as Vec3);
  cord(L, lead, Math.atan2(back[0], back[2]), W * 0.7, true);
}

/** A floor lamp as it ships: base, pole sections and shade packed side by side. */
function packedFloorLamp(c: BuildCtx, L: LampKit, kind: 'arc' | 'tripod') {
  const { k, W, H, D } = c;
  const hB = H * 0.08;
  if (kind === 'arc') heavyBase(L, W * 0.8, hB, D * 0.8);
  else k.box(W * 0.8, hB * 0.6, D * 0.8, k.plastic('#d9d2c4', 0.9), [0, hB * 0.3, 0], 0.004); // moulded pulp tray
  const stem = L.wood && kind === 'arc' ? L.accent : L.body;
  for (let i = 0; i < 3; i++) rod(k, [-W * 0.3 + i * 0.024, hB, -D * 0.3], [-W * 0.3 + i * 0.024, H * 0.95, -D * 0.3], kind === 'tripod' ? 0.012 : 0.009, kind === 'tripod' ? 0.009 : 0.009, stem);
  const r = Math.min(W, D) * 0.3;
  if (kind === 'arc') {
    const hs = r * 0.8;
    latheM(
      k,
      smoothOpen(
        [
          [0.014, hs],
          [r * 0.5, hs * 0.92],
          [r * 0.85, hs * 0.6],
          [r, 0],
        ],
        30,
      ).reverse(),
      L.wood ? L.accent : L.gloss,
      0,
      [W * 0.12, hB + hs, D * 0.12], // upside down, resting on its crown
    ).rotation.x = Math.PI;
  } else {
    const g = k.group([W * 0.12, hB, D * 0.12]);
    fabricShade(L, { rTop: r * 0.92, rBot: r, h: H * 0.5, y: 0, parent: g });
  }
}

/** Balanced-arm desk lamp: twin-rod arms with springs and knuckle joints, cone shade. */
function deskLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const arm = L.wood ? L.accent : L.body;
  const shadeMat = L.wood ? L.accent : L.gloss;
  const knob = L.metal ? k.plastic('#1d1e21', 0.45) : L.accent;
  const rb = W * 0.3;
  const hb = H * 0.05;
  latheM(
    k,
    [
      [0, 0],
      [rb, 0],
      [rb + 0.002, hb * 0.5],
      [rb * 0.92, hb],
      [rb * 0.42, hb],
      [rb * 0.38, hb * 1.5],
      [0, hb * 1.5],
    ],
    L.body,
    0,
  );
  // yoke on the base
  const p0: P = [0, hb * 1.5 + 0.03];
  for (const z of [-0.013, 0.013]) k.box(0.022, 0.04, 0.004, arm, [0, hb * 1.5 + 0.018, z], 0.002);
  const joint = (p: P) => {
    k.cyl(0.0095, 0.0095, 0.036, arm, [p[0], p[1], 0], [Math.PI / 2, 0, 0], 20);
    k.part(k.cyl(0.013, 0.013, 0.006, knob, [p[0], p[1], 0.021], [Math.PI / 2, 0, 0], 24));
  };
  const L1 = H * 0.46;
  const L2 = H * 0.44;
  const a1 = 0.3;
  const p1: P = [p0[0] + Math.sin(a1) * L1, p0[1] + Math.cos(a1) * L1];
  const a2 = 0.22;
  const p2: P = [p1[0] - Math.cos(a2) * L2, p1[1] + Math.sin(a2) * L2];
  for (const z of [-0.009, 0.009]) {
    rod(k, [p0[0], p0[1], z], [p1[0], p1[1], z], 0.0034, 0.0034, arm, undefined, 12);
    rod(k, [p1[0], p1[1], z], [p2[0], p2[1], z], 0.0034, 0.0034, arm, undefined, 12);
  }
  joint(p0);
  joint(p1);
  joint(p2);
  // springs beside the lower arm
  const steel = k.metal('#c4c7cc', 0.25);
  const dir = new THREE.Vector2(p1[0] - p0[0], p1[1] - p0[1]).normalize();
  const nrm = new THREE.Vector2(dir.y, -dir.x);
  for (const z of [-0.016, 0.016]) {
    const pts: Vec3[] = [];
    const a = new THREE.Vector2(p0[0], p0[1]).addScaledVector(dir, L1 * 0.08).addScaledVector(nrm, -0.014);
    const turns = 16;
    const len = L1 * 0.42;
    for (let i = 0; i <= turns * 10; i++) {
      const t = i / (turns * 10);
      const ang = t * turns * Math.PI * 2;
      const c2 = a
        .clone()
        .addScaledVector(dir, len * t)
        .addScaledVector(nrm, Math.cos(ang) * 0.0045);
      pts.push([c2.x, c2.y, z + Math.sin(ang) * 0.0045]);
    }
    tubeM(k, pts, 0.0008, steel, 0, false, undefined, turns * 14);
    rod(k, [a.x, a.y, z], [p0[0], p0[1] - 0.012, z], 0.0008, 0.0008, steel, undefined, 6);
  }
  // shade, opening down and forward
  const hS = H * 0.2;
  const rS = W * 0.24;
  const head = k.group([p2[0], p2[1], 0], [0, 0, -0.55]);
  const prof = smoothOpen(
    [
      [0.016, hS],
      [0.02, hS * 0.9],
      [rS * 0.5, hS * 0.55],
      [rS * 0.92, hS * 0.12],
      [rS, 0],
    ],
    36,
  );
  latheM(k, [[1e-4, hS + 0.008] as P, [0.016, hS + 0.008] as P, ...prof].reverse(), shadeMat, 0, [0, -hS - 0.012, 0], head);
  latheM(
    k,
    prof.map(([r, y]) => [Math.max(1e-4, r - 0.0018), y] as P),
    innerGlow(L),
    0,
    [0, -hS - 0.012, 0],
    head,
  );
  k.torus(rS, 0.0024, shadeMat, [0, -hS - 0.012, 0], [Math.PI / 2, 0, 0], Math.PI * 2, head);
  bulb(L, [0, -hS * 0.62, 0], rS * 0.3, true, head);
  k.part(k.cyl(0.004, 0.004, 0.012, knob, [0.012, -0.006, 0], [0, 0, Math.PI / 2], 12, head));
  cord(L, [[rb * 0.7, hb * 0.5, -rb * 0.5]], Math.PI * 0.7, W * 0.7, true);
}

/** Banker's lamp: stepped base, brass stem, emerald glass shade with opal lining and a pull chain. */
function bankerLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const bw = W * 0.62;
  const bd = W * 0.4;
  const bh = H * 0.06;
  const trim = L.wood ? L.accent : L.body;
  boxM(k, bw, bh, bd, bh * 0.35, L.body, 0, [0, bh / 2, 0]);
  boxM(k, bw * 0.8, bh * 0.6, bd * 0.76, bh * 0.25, trim, 0, [0, bh * 1.3, 0]);
  const stemTop = H * 0.68;
  rod(k, [0, bh * 1.6, 0], [0, stemTop, 0], 0.0075, 0.0075, trim, undefined, 20);
  for (const [y, r] of [
    [H * 0.22, 0.012],
    [H * 0.45, 0.0105],
    [stemTop, 0.011],
  ])
    k.cyl(r, r, 0.012, trim, [0, y, 0], [0, 0, 0], 20);
  const sx = W * 0.48;
  const sy = H * 0.14;
  const sz = W * 0.21;
  const shadeY = stemTop + H * 0.075;
  const shadeZ = W * 0.05;
  rod(k, [0, stemTop, 0], [0, shadeY + sy * 0.92, shadeZ], 0.0045, 0.0045, trim, undefined, 12);
  const g = k.group([0, shadeY, shadeZ], [0.22, 0, 0]);
  const glass = k.memo(
    `banker:glass:${L.lit}`,
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#0a4a2d',
        roughness: 0.06,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        emissive: L.lit ? '#0e5a35' : '#000000',
        emissiveIntensity: L.lit ? 0.22 : 0,
      }),
  );
  const dome = new THREE.SphereGeometry(1, k.hq ? 64 : 32, k.hq ? 24 : 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const o = addMesh(k, dome, glass, [0, 0, 0], [0, 0, 0], g);
  o.scale.set(sx, sy, sz);
  const i = addMesh(k, dome.clone(), innerGlow(L, '#f4f1e8'), [0, -0.0005, 0], [0, 0, 0], g);
  i.scale.set(sx * 0.985, sy * 0.97, sz * 0.97);
  const rim: Vec3[] = [];
  for (let t = 0; t < 40; t++) rim.push([Math.cos((t / 40) * Math.PI * 2) * sx, 0, Math.sin((t / 40) * Math.PI * 2) * sz]);
  tubeM(k, rim, 0.0028, L.accent, 0, true, g, 80);
  k.part(k.sphere(0.008, L.accent, [0, sy + 0.004, 0], [1, 0.8, 1], g));
  bulb(L, [0, sy * 0.35, 0], Math.min(sz * 0.35, W * 0.05), true, g);
  // pull chain
  const cx = sx * 0.55;
  const cz = shadeZ + 0.012;
  const ctop = shadeY - 0.004 - Math.sin(0.22) * 0.012;
  const chain = k.part(k.group([cx, ctop, cz]));
  for (let b = 0; b < 16; b++) k.sphere(0.0018, L.accent, [0, -b * 0.0045, 0], undefined, chain);
  k.cyl(0.003, 0.0045, 0.014, L.accent, [0, -16 * 0.0045 - 0.006, 0], [0, 0, 0], 12, chain);
  cord(L, [[0, bh * 0.4, -bd * 0.5]], Math.PI * 0.82, W * 0.6);
}

/** LED task lamp: weighted disc base with a touch dimmer, flat hinged arms, slim LED bar head. */
function taskLamp(c: BuildCtx, L: LampKit) {
  const { k, W, H } = c;
  const body = L.wood ? k.plastic('#26272b', 0.45) : L.body;
  const rb = W * 0.3;
  const hb = H * 0.045;
  latheM(
    k,
    [
      [0, 0],
      [rb, 0],
      [rb + 0.002, hb * 0.4],
      [rb * 0.97, hb],
      [0, hb],
    ],
    body,
    0,
  );
  k.torus(0.008, 0.0012, glowMat(L, '#dfeaff', 1.6), [rb * 0.45, hb + 0.0006, rb * 0.45], [Math.PI / 2, 0, 0]);
  k.box(0.008, 0.003, 0.002, k.plastic('#111111', 0.4), [0, hb * 0.5, -rb - 0.0015], 0.0008);
  const bar = (a: P, b: P) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const z of [-0.008, 0.008]) k.box(0.012, len, 0.004, body, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], 0.0015, [0, 0, -Math.atan2(b[0] - a[0], b[1] - a[1])]);
  };
  const hinge = (p: P) => k.cyl(0.0085, 0.0085, 0.026, body, [p[0], p[1], 0], [Math.PI / 2, 0, 0], 20);
  const p0: P = [0, hb + 0.014];
  k.cyl(0.012, 0.014, 0.014, body, [0, hb + 0.007, 0], [0, 0, 0], 20);
  const L1 = H * 0.5;
  const L2 = H * 0.46;
  const p1: P = [Math.sin(0.18) * L1, p0[1] + Math.cos(0.18) * L1];
  const p2: P = [p1[0] - Math.cos(0.1) * L2, p1[1] + Math.sin(0.1) * L2];
  bar(p0, p1);
  bar(p1, p2);
  hinge(p0);
  hinge(p1);
  hinge(p2);
  const hl = W * 0.78;
  const headMat = L.wood ? L.body : body;
  boxM(k, hl, 0.012, 0.046, 0.0055, headMat, 0, [p2[0] - hl / 2 + 0.01, p2[1], 0]);
  k.plane(hl * 0.88, 0.032, glowMat(L, '#eef5ff', 2.4), [p2[0] - hl / 2 + 0.01, p2[1] - 0.0062, 0], [Math.PI / 2, 0, 0]);
  cord(L, [[rb * 0.6, hb * 0.4, -rb * 0.7]], Math.PI * 0.72, W * 0.6);
}

/** Globe pendant, photographed resting on the table: opal globe, fitter, cord coiled to the canopy. */
function pendantLamp(c: BuildCtx, L: LampKit) {
  const { k, W } = c;
  const rG = W * 0.42;
  const neck = Math.min(0.045, rG * 0.45);
  const t0 = Math.asin(neck / rG);
  const opal = k.memo(
    `opal:${L.lit}`,
    () => new THREE.MeshPhysicalMaterial({ color: '#f7f4ee', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, emissive: L.lit ? '#ffe6bd' : '#000000', emissiveIntensity: L.lit ? 0.5 : 0 }),
  );
  addMesh(k, new THREE.SphereGeometry(rG, k.hq ? 72 : 36, k.hq ? 48 : 24, 0, Math.PI * 2, t0, Math.PI - t0), opal, [0, rG, 0]);
  const neckY = rG + rG * Math.cos(t0);
  const fitter = L.wood ? L.accent : L.body;
  k.cyl(neck + 0.004, neck + 0.004, 0.034, fitter, [0, neckY + 0.012, 0], [0, 0, 0], 32);
  k.cyl(neck + 0.009, neck + 0.009, 0.005, fitter, [0, neckY - 0.002, 0], [0, 0, 0], 32);
  k.cyl(0.008, 0.012, 0.016, fitter, [0, neckY + 0.037, 0], [0, 0, 0], 16);
  // cord: up out of the fitter, over and down to the table, a loose coil, then the canopy
  const top = neckY + 0.045;
  const pts: Vec3[] = [
    [0, top, 0],
    [0, top + 0.03, 0],
    [rG * 0.5, top + 0.035, -rG * 0.2],
    [rG * 1.05, top * 0.55, -rG * 0.45],
    [rG * 1.35, 0.004, -rG * 0.5],
  ];
  const cc: P = [rG * 1.75, -rG * 0.25];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * 1.1 + (i / 14) * Math.PI * 2.6;
    const rr = rG * (0.32 + i * 0.012);
    pts.push([cc[0] + Math.cos(a) * rr, 0.004 + i * 0.0004, cc[1] + Math.sin(a) * rr]);
  }
  tubeM(k, pts, 0.0028, k.fabric('#1d1d1f', 'knit'), 0.02, false, undefined, 200);
  const last = pts[pts.length - 1];
  const rc2 = Math.max(0.05, rG * 0.5);
  latheM(
    k,
    [
      [rc2, 0],
      [rc2, 0.008],
      [rc2 * 0.9, 0.02],
      [0.012, 0.028],
      [1e-4, 0.028],
    ],
    fitter,
    0,
    [last[0] + rc2 * 0.9, 0, last[2] + rc2 * 0.4],
  );
}

export function lamp(c: BuildCtx) {
  const L = lampKit(c);
  const m = c.item.model;
  if (/Arc/.test(m)) return arcLamp(c, L);
  if (/Tripod/.test(m)) return tripodLamp(c, L);
  if (/Banker/.test(m)) return bankerLamp(c, L);
  if (/Task|LED/.test(m)) return taskLamp(c, L);
  if (/Pendant|Globe/.test(m)) return pendantLamp(c, L);
  if (/Desk/.test(m)) return deskLamp(c, L);
  if (/Mushroom/.test(m)) return mushroomLamp(c, L);
  switch (c.rc.shape) {
    case 'floor':
      return tripodLamp(c, L);
    case 'desk':
      return deskLamp(c, L);
    case 'pendant':
      return pendantLamp(c, L);
    default:
      return tableLamp(c, L);
  }
}
