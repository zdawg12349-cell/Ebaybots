import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Rng } from '../lib/rng';
import { luminance, mixHex } from '../catalog/colors';

/*
 * Building blocks for procedural product models: PBR materials with procedural wear
 * (scratches, scuffs, grime, yellowing), printed labels/logos, screens (with cracks),
 * fabric/wood/leather textures, and geometry helpers. Units are meters.
 */

export type Vec3 = [number, number, number];

/* ───────────────────────── texture cache ───────────────────────── */

const texCache = new Map<string, THREE.Texture>();
export function cached(key: string, make: () => THREE.Texture): THREE.Texture {
  let t = texCache.get(key);
  if (!t) {
    if (texCache.size > 220) {
      // evict oldest third
      let i = 0;
      for (const [k, v] of texCache) {
        if (i++ > 70) break;
        v.dispose();
        texCache.delete(k);
      }
    }
    t = make();
    texCache.set(key, t);
  }
  return t;
}

export function makeCanvas(w: number, h = w): [HTMLCanvasElement | OffscreenCanvas, CanvasRenderingContext2D] {
  let c: HTMLCanvasElement | OffscreenCanvas;
  if (typeof document !== 'undefined') {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
  } else {
    c = new OffscreenCanvas(w, h);
  }
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  return [c, ctx];
}

function canvasTex(c: HTMLCanvasElement | OffscreenCanvas, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((x) => x + x)
          .join('')
      : h,
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* ───────────────────────── wear ───────────────────────── */

export interface WearOpts {
  wear: number;
  seed: number;
  kind: 'plastic' | 'metal' | 'fabric' | 'leather' | 'wood' | 'rubber' | 'paper';
  age: number; // 0..1 how old the item design is (drives yellowing)
}

/** Color map with grime, scuffs, scratches and yellowing baked in. */
export function wearMaps(baseHex: string, o: WearOpts, res = 512): { map: THREE.Texture; bump: THREE.Texture } {
  const wb = Math.round(o.wear * 12) / 12;
  const key = `w:${baseHex}:${wb}:${o.seed % 6}:${o.kind}:${Math.round(o.age * 4)}:${res}`;
  const map = cached(key, () => {
    const [c, g] = makeCanvas(res);
    const r = new Rng(o.seed * 31 + 7);
    g.fillStyle = baseHex;
    g.fillRect(0, 0, res, res);
    const lum = luminance(baseHex);
    // subtle base noise so surfaces never look flat
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rgba(lum > 0.5 ? '#000000' : '#ffffff', r.float(0.006, 0.02));
      const s = r.float(4, 40);
      g.fillRect(r.float(0, res), r.float(0, res), s, s);
    }
    const w = o.wear;
    if (w > 0) {
      // yellowing of light plastics
      if ((o.kind === 'plastic' || o.kind === 'paper') && lum > 0.55) {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = rgba('#e9cf86', Math.min(0.75, w * 0.55 + o.age * w * 0.5));
        g.fillRect(0, 0, res, res);
        g.globalCompositeOperation = 'source-over';
      }
      // grime / dirt blotches
      const grime = Math.floor(w * 34);
      for (let i = 0; i < grime; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const rad = r.float(10, 90) * (0.5 + w);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        const dirt = o.kind === 'fabric' ? '#5b4a36' : '#3a3228';
        grd.addColorStop(0, rgba(dirt, r.float(0.05, 0.22) * w));
        grd.addColorStop(1, rgba(dirt, 0));
        g.fillStyle = grd;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // scuffs: soft short strokes
      const scuffs = Math.floor(w * 46);
      g.lineCap = 'round';
      for (let i = 0; i < scuffs; i++) {
        g.strokeStyle = rgba(lum > 0.5 ? '#6f6a62' : '#bdb7ad', r.float(0.06, 0.2));
        g.lineWidth = r.float(3, 12);
        const x = r.float(0, res);
        const y = r.float(0, res);
        const a = r.float(0, Math.PI);
        const len = r.float(8, 40);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
      // scratches: thin bright lines (metal shows bright, plastic whitens)
      if (o.kind !== 'fabric') {
        const scratches = Math.floor(w * w * 140 + w * 12);
        for (let i = 0; i < scratches; i++) {
          g.strokeStyle = rgba(o.kind === 'metal' ? '#f4f4f4' : lum > 0.6 ? '#8a8378' : '#e8e4dc', r.float(0.35, 0.85));
          g.lineWidth = r.float(0.6, 1.8);
          const x = r.float(0, res);
          const y = r.float(0, res);
          const a = r.float(0, Math.PI * 2);
          const len = r.float(10, 90) * (0.4 + w);
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
          g.stroke();
        }
      } else {
        // pilling & fading on fabric
        g.globalCompositeOperation = 'screen';
        g.fillStyle = rgba('#ffffff', w * 0.12);
        g.fillRect(0, 0, res, res);
        g.globalCompositeOperation = 'source-over';
        for (let i = 0; i < w * 500; i++) {
          g.fillStyle = rgba('#ffffff', r.float(0.05, 0.18));
          g.beginPath();
          g.arc(r.float(0, res), r.float(0, res), r.float(0.6, 2), 0, Math.PI * 2);
          g.fill();
        }
      }
      // chips / deep gouges at high wear
      if (w > 0.6) {
        for (let i = 0; i < (w - 0.6) * 40; i++) {
          g.fillStyle = rgba(lum > 0.5 ? '#4a463f' : '#9c968c', r.float(0.4, 0.8));
          g.beginPath();
          const x = r.float(0, res);
          const y = r.float(0, res);
          const s = r.float(2, 7);
          g.moveTo(x, y);
          g.lineTo(x + s, y + r.float(-s, s));
          g.lineTo(x + r.float(-s, s), y + s);
          g.closePath();
          g.fill();
        }
      }
    }
    return canvasTex(c);
  });
  const bump = cached(key + ':b', () => {
    const [c, g] = makeCanvas(res / 2);
    const rs = res / 2;
    const r = new Rng(o.seed * 31 + 7);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, rs, rs);
    const w = o.wear;
    g.lineCap = 'round';
    const n = Math.floor(w * w * 140 + w * 12);
    for (let i = 0; i < n; i++) {
      g.strokeStyle = 'rgba(30,30,30,0.9)';
      g.lineWidth = r.float(0.5, 1.4);
      const x = r.float(0, rs);
      const y = r.float(0, rs);
      const a = r.float(0, Math.PI * 2);
      const len = r.float(5, 45) * (0.4 + w);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    return canvasTex(c, false);
  });
  return { map, bump };
}

/* ───────────────────────── printed things ───────────────────────── */

export interface LabelOpts {
  bg?: string;
  fg?: string;
  font?: string;
  weight?: number;
  w?: number;
  h?: number;
  align?: CanvasTextAlign;
  sub?: string;
  border?: string;
  italic?: boolean;
  transparent?: boolean;
  letterSpacing?: number;
}

export function labelTexture(text: string, o: LabelOpts = {}): THREE.Texture {
  const w = o.w ?? 512;
  const h = o.h ?? 128;
  const key = `l:${text}:${JSON.stringify(o)}`;
  return cached(key, () => {
    const [c, g] = makeCanvas(w, h);
    if (!o.transparent) {
      g.fillStyle = o.bg ?? '#ffffff';
      g.fillRect(0, 0, w, h);
    }
    if (o.border) {
      g.strokeStyle = o.border;
      g.lineWidth = Math.max(2, h * 0.04);
      g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
    }
    g.fillStyle = o.fg ?? '#111111';
    const size = o.sub ? h * 0.42 : h * 0.62;
    g.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 800} ${size}px ${o.font ?? 'Inter, Helvetica, Arial, sans-serif'}`;
    g.textAlign = o.align ?? 'center';
    g.textBaseline = 'middle';
    const x = o.align === 'left' ? h * 0.2 : o.align === 'right' ? w - h * 0.2 : w / 2;
    const maxW = w * 0.92;
    let m = g.measureText(text).width;
    if (m > maxW) {
      g.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 800} ${size * (maxW / m)}px ${o.font ?? 'Inter, Helvetica, Arial, sans-serif'}`;
      m = maxW;
    }
    g.fillText(text, x, o.sub ? h * 0.36 : h * 0.53);
    if (o.sub) {
      g.font = `600 ${h * 0.22}px Inter, Helvetica, Arial, sans-serif`;
      g.globalAlpha = 0.8;
      g.fillText(o.sub, x, h * 0.75);
      g.globalAlpha = 1;
    }
    return canvasTex(c);
  });
}

export type ScreenKind = 'ui' | 'game' | 'off' | 'photo' | 'watch' | 'code' | 'reader' | 'scope' | 'meter';

export function screenTexture(kind: ScreenKind, seed: number, accent: string, cracked: number, aspect = 0.5): THREE.Texture {
  const key = `s:${kind}:${seed % 12}:${accent}:${Math.round(cracked * 4)}:${aspect.toFixed(2)}`;
  return cached(key, () => {
    const w = 512;
    const h = Math.round(512 / Math.max(0.3, Math.min(3, aspect)));
    const [c, g] = makeCanvas(w, Math.min(1024, h));
    const H = Math.min(1024, h);
    const r = new Rng(seed);
    if (kind === 'off') {
      const grd = g.createLinearGradient(0, 0, w, H);
      grd.addColorStop(0, '#0b0d12');
      grd.addColorStop(0.5, '#151a22');
      grd.addColorStop(1, '#07080b');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, H);
    } else if (kind === 'reader') {
      g.fillStyle = '#e9e6dc';
      g.fillRect(0, 0, w, H);
      g.fillStyle = '#3b3a36';
      for (let y = 40; y < H - 40; y += 18) {
        const lw = r.float(0.6, 0.92) * (w - 80);
        g.fillRect(40, y, lw, 7);
      }
    } else if (kind === 'scope' || kind === 'meter') {
      g.fillStyle = kind === 'meter' ? '#b7c4a0' : '#061206';
      g.fillRect(0, 0, w, H);
      if (kind === 'scope') {
        g.strokeStyle = 'rgba(80,255,120,0.25)';
        for (let x = 0; x < w; x += w / 10) g.strokeRect(x, 0, 0.5, H);
        for (let y = 0; y < H; y += H / 8) g.strokeRect(0, y, w, 0.5);
        g.strokeStyle = '#4dff7a';
        g.lineWidth = 3;
        g.beginPath();
        for (let x = 0; x <= w; x += 4) {
          const y = H / 2 + Math.sin(x / 22 + seed) * H * 0.25;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      } else {
        g.fillStyle = '#1d2418';
        g.font = `700 ${H * 0.5}px "Courier New", monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(`${r.float(1, 240).toFixed(2)}`, w / 2, H / 2);
      }
    } else if (kind === 'watch') {
      g.fillStyle = '#05070a';
      g.fillRect(0, 0, w, H);
      g.fillStyle = '#ffffff';
      g.font = `700 ${w * 0.26}px Inter, Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${r.int(1, 12)}:${String(r.int(0, 59)).padStart(2, '0')}`, w / 2, H * 0.45);
      const rings = ['#ff3b5c', '#9cff3b', '#3bd5ff'];
      rings.forEach((col, i) => {
        g.strokeStyle = col;
        g.lineWidth = w * 0.035;
        g.beginPath();
        g.arc(w / 2, H * 0.78, w * (0.12 - i * 0.035), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r.float(0.4, 0.95));
        g.stroke();
      });
    } else if (kind === 'code') {
      g.fillStyle = '#1b1f2a';
      g.fillRect(0, 0, w, H);
      for (let y = 20; y < H - 10; y += 16) {
        let x = 20 + r.int(0, 3) * 24;
        while (x < w - 40) {
          const lw = r.int(18, 90);
          g.fillStyle = r.pick(['#7aa2f7', '#9ece6a', '#e0af68', '#bb9af7', '#c0caf5', '#565f89']);
          g.fillRect(x, y, lw, 8);
          x += lw + 8;
          if (r.chance(0.3)) break;
        }
      }
    } else {
      // wallpaper gradient + UI chrome / game scene
      const a = mixHex(accent, '#1a1f3a', 0.35);
      const b = mixHex(accent, '#ff9a6b', 0.4);
      const grd = g.createLinearGradient(0, 0, w, H);
      grd.addColorStop(0, a);
      grd.addColorStop(1, b);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, H);
      for (let i = 0; i < 6; i++) {
        const x = r.float(0, w);
        const y = r.float(0, H);
        const rad = r.float(60, 220);
        const rg = g.createRadialGradient(x, y, 0, x, y, rad);
        rg.addColorStop(0, `rgba(255,255,255,${r.float(0.08, 0.25)})`);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, w, H);
      }
      if (kind === 'ui') {
        const cols = 4;
        const size = w / 7;
        const gap = (w - cols * size) / (cols + 1);
        for (let row = 0; row < Math.min(5, Math.floor((H * 0.7) / (size + gap))); row++) {
          for (let col = 0; col < cols; col++) {
            g.fillStyle = `hsl(${r.int(0, 360)} 70% ${r.int(45, 65)}%)`;
            const x = gap + col * (size + gap);
            const y = H * 0.12 + row * (size + gap);
            roundRect(g, x, y, size, size, size * 0.24);
            g.fill();
          }
        }
        g.fillStyle = 'rgba(255,255,255,0.35)';
        roundRect(g, w * 0.08, H - size * 1.5, w * 0.84, size * 1.2, size * 0.35);
        g.fill();
      } else if (kind === 'game') {
        g.fillStyle = 'rgba(20,40,20,0.55)';
        g.beginPath();
        g.moveTo(0, H * 0.75);
        for (let x = 0; x <= w; x += 32) g.lineTo(x, H * (0.62 + Math.sin(x / 60 + seed) * 0.06));
        g.lineTo(w, H);
        g.lineTo(0, H);
        g.fill();
        g.fillStyle = '#ffd34d';
        g.beginPath();
        g.arc(w * 0.78, H * 0.22, H * 0.08, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        roundRect(g, w * 0.42, H * 0.5, w * 0.06, H * 0.12, 6);
        g.fill();
      } else if (kind === 'photo') {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(0, H * 0.66, w, H * 0.34);
      }
    }
    if (cracked > 0) drawCracks(g, w, H, cracked, seed);
    return canvasTex(c);
  });
}

function drawCracks(g: CanvasRenderingContext2D, w: number, h: number, amt: number, seed: number) {
  const r = new Rng(seed * 13 + 5);
  const cx = r.float(w * 0.2, w * 0.8);
  const cy = r.float(h * 0.2, h * 0.8);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineCap = 'round';
  const spokes = Math.floor(6 + amt * 10);
  for (let i = 0; i < spokes; i++) {
    let x = cx;
    let y = cy;
    let a = (i / spokes) * Math.PI * 2 + r.float(-0.3, 0.3);
    g.lineWidth = r.float(0.8, 2.2);
    g.beginPath();
    g.moveTo(x, y);
    const steps = r.int(4, 9);
    for (let s = 0; s < steps; s++) {
      const len = r.float(20, 70) * (0.6 + amt);
      a += r.float(-0.35, 0.35);
      x += Math.cos(a) * len;
      y += Math.sin(a) * len;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.4)';
  for (let k = 1; k <= 3; k++) {
    g.beginPath();
    g.arc(cx, cy, k * 18 * (0.6 + amt), 0, Math.PI * 2);
    g.stroke();
  }
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Woven fabric / knit / denim micro-texture. */
export function fabricTexture(hex: string, kind: 'knit' | 'denim' | 'canvas' | 'fleece' | 'mesh' | 'felt', wear: number, seed: number): THREE.Texture {
  const key = `f:${hex}:${kind}:${Math.round(wear * 6)}:${seed % 4}`;
  return cached(key, () => {
    const res = 256;
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed);
    g.fillStyle = hex;
    g.fillRect(0, 0, res, res);
    const lum = luminance(hex);
    const dark = rgba('#000000', lum > 0.5 ? 0.08 : 0.18);
    const light = rgba('#ffffff', lum > 0.5 ? 0.1 : 0.08);
    if (kind === 'knit' || kind === 'fleece') {
      for (let y = 0; y < res; y += 4) {
        for (let x = 0; x < res; x += 4) {
          g.fillStyle = (x + y) % 8 === 0 ? dark : light;
          g.fillRect(x, y, 2, 3);
        }
      }
    } else if (kind === 'denim') {
      for (let i = -res; i < res; i += 3) {
        g.strokeStyle = i % 6 === 0 ? rgba('#ffffff', 0.12) : dark;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + res, res);
        g.stroke();
      }
    } else if (kind === 'mesh') {
      for (let y = 0; y < res; y += 8)
        for (let x = (y / 8) % 2 ? 4 : 0; x < res; x += 8) {
          g.fillStyle = dark;
          g.beginPath();
          g.arc(x, y, 2.2, 0, Math.PI * 2);
          g.fill();
        }
    } else {
      for (let y = 0; y < res; y += 3) {
        g.fillStyle = y % 6 ? dark : light;
        g.fillRect(0, y, res, 1);
      }
      for (let x = 0; x < res; x += 3) {
        g.fillStyle = x % 6 ? rgba('#000000', 0.04) : light;
        g.fillRect(x, 0, 1, res);
      }
    }
    if (wear > 0) {
      for (let i = 0; i < wear * 30; i++) {
        const x = r.float(0, res);
        const y = r.float(0, res);
        const rad = r.float(8, 50);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, rgba('#4b3d2c', 0.25 * wear));
        grd.addColorStop(1, rgba('#4b3d2c', 0));
        g.fillStyle = grd;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.fillStyle = rgba('#ffffff', wear * 0.1);
      g.fillRect(0, 0, res, res);
    }
    const t = canvasTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    return t;
  });
}

export function woodTexture(hex: string, seed: number, wear = 0): THREE.Texture {
  const key = `wood:${hex}:${seed % 5}:${Math.round(wear * 5)}`;
  return cached(key, () => {
    const res = 512;
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed);
    g.fillStyle = hex;
    g.fillRect(0, 0, res, res);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = rgba(i % 3 ? '#2a1708' : '#ffffff', r.float(0.03, 0.12));
      g.lineWidth = r.float(1, 4);
      g.beginPath();
      const y0 = r.float(0, res);
      g.moveTo(0, y0);
      for (let x = 0; x <= res; x += 16) g.lineTo(x, y0 + Math.sin(x / r.float(30, 90) + i) * r.float(2, 9));
      g.stroke();
    }
    if (wear > 0) {
      for (let i = 0; i < wear * 60; i++) {
        g.strokeStyle = rgba('#f5e6cc', r.float(0.2, 0.5));
        g.lineWidth = r.float(0.5, 1.5);
        g.beginPath();
        const x = r.float(0, res);
        const y = r.float(0, res);
        g.moveTo(x, y);
        g.lineTo(x + r.float(-40, 40), y + r.float(-10, 10));
        g.stroke();
      }
    }
    return canvasTex(c);
  });
}

/** Simple stripe/print pattern for garments and boxes. */
export function graphicTexture(seed: number, colors: string[], kind: 'stripes' | 'logo' | 'camo' | 'plaid', text?: string): THREE.Texture {
  const key = `g:${seed % 9}:${colors.join(',')}:${kind}:${text ?? ''}`;
  return cached(key, () => {
    const res = 512;
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed);
    g.fillStyle = colors[0];
    g.fillRect(0, 0, res, res);
    if (kind === 'stripes') {
      for (let y = 0; y < res; y += 48) {
        g.fillStyle = colors[1] ?? '#ffffff';
        g.fillRect(0, y, res, 16);
      }
    } else if (kind === 'camo') {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = r.pick(colors.slice(1).length ? colors.slice(1) : ['#556b2f', '#8b7d5a', '#2f3a24']);
        g.beginPath();
        const x = r.float(0, res);
        const y = r.float(0, res);
        g.ellipse(x, y, r.float(20, 70), r.float(12, 40), r.float(0, Math.PI), 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'plaid') {
      for (let x = 0; x < res; x += 64) {
        g.fillStyle = rgba(colors[1] ?? '#ffffff', 0.35);
        g.fillRect(x, 0, 22, res);
        g.fillRect(0, x, res, 22);
      }
    } else if (kind === 'logo' && text) {
      g.fillStyle = colors[1] ?? '#ffffff';
      g.font = `900 ${res * 0.16}px Inter, Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text.toUpperCase(), res / 2, res * 0.42);
    }
    return canvasTex(c);
  });
}

/** Wrinkly shrink-film normal-ish map for plastic wrap. */
export function filmTexture(): THREE.Texture {
  return cached('film', () => {
    const res = 256;
    const [c, g] = makeCanvas(res);
    const r = new Rng(99);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, res, res);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${r.chance(0.5) ? 255 : 0},${r.chance(0.5) ? 255 : 0},255,${r.float(0.08, 0.25)})`;
      g.lineWidth = r.float(1, 6);
      g.beginPath();
      const x = r.float(0, res);
      const y = r.float(0, res);
      g.moveTo(x, y);
      g.bezierCurveTo(x + r.float(-60, 60), y + r.float(-60, 60), x + r.float(-60, 60), y + r.float(-60, 60), x + r.float(-90, 90), y + r.float(-90, 90));
      g.stroke();
    }
    const t = canvasTex(c, false);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/* ───────────────────────── organic geometry ───────────────────────── */

export interface ShellOpts {
  /** height of the surface above `base` at a point (x, z) of the footprint */
  height: (x: number, z: number) => number;
  /** y of the rim, where the dome meets the side wall */
  base?: number;
  /** straight side wall below the rim, down to the flat underside */
  skirt?: number;
  /** superellipse exponent of the dome's falloff to the rim: 2 = round, 4 = boxy */
  n?: number;
  rings?: number;
}

/**
 * A closed domed shell over a star-shaped footprint (points in XZ, e.g. from
 * Kit.smooth): the shape of a mouse, a controller body, a pebble. The surface rises from
 * the rim with a vertical tangent, so edges come out rounded rather than bevelled, and the
 * underside is flat. UVs are planar from above so wear maps and decals land sensibly.
 */
export function shellGeometry(outline0: [number, number][], o: ShellOpts): THREE.BufferGeometry {
  // drop a repeated closing point, and wind the footprint so the dome faces up
  let outline = outline0.slice();
  const [fx, fz] = outline[0];
  const [lx, lz] = outline[outline.length - 1];
  if (Math.hypot(fx - lx, fz - lz) < 1e-7) outline.pop();
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x1, z1] = outline[i];
    const [x2, z2] = outline[(i + 1) % outline.length];
    area += x1 * z2 - x2 * z1;
  }
  if (area > 0) outline = outline.reverse();
  const N = outline.length;
  const R = o.rings ?? 18;
  const n = o.n ?? 2.4;
  const base = o.base ?? 0;
  const skirt = o.skirt ?? 0;
  let cx = 0;
  let cz = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of outline) {
    cx += x / N;
    cz += z / N;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const push = (x: number, y: number, z: number) => {
    pos.push(x, y, z);
    uv.push((x - minX) / (maxX - minX || 1), (z - minZ) / (maxZ - minZ || 1));
  };
  // rings from the crown (s = 0) to the rim (s = 1), denser toward the rim where it curves
  const ringS: number[] = [];
  for (let j = 0; j <= R; j++) ringS.push(Math.sin(((j / R) * Math.PI) / 2));
  for (const s of ringS)
    for (let i = 0; i < N; i++) {
      const x = cx + (outline[i][0] - cx) * s;
      const z = cz + (outline[i][1] - cz) * s;
      const f = s >= 1 ? 0 : Math.pow(1 - Math.pow(s, n), 1 / n);
      push(x, base + Math.max(0, o.height(x, z)) * f, z);
    }
  let rows = R + 1;
  if (skirt > 0) {
    for (const t of [0.5, 1]) for (let i = 0; i < N; i++) push(outline[i][0], base - skirt * t, outline[i][1]);
    rows += 2;
  }
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i;
      const b = j * N + ((i + 1) % N);
      const c2 = (j + 1) * N + i;
      const d = (j + 1) * N + ((i + 1) % N);
      idx.push(a, c2, b, b, c2, d);
    }
  // flat underside
  const bottomY = base - skirt;
  const centre = pos.length / 3;
  push(cx, bottomY, cz);
  const ringStart = pos.length / 3;
  for (let i = 0; i < N; i++) push(outline[i][0], bottomY, outline[i][1]);
  for (let i = 0; i < N; i++) idx.push(centre, ringStart + ((i + 1) % N), ringStart + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface LoftSection {
  y: number;
  /** width (x) and depth (z) of the rounded rectangle at this height */
  w: number;
  d: number;
  /** corner radius */
  r: number;
  /** centre offset in z (lets a body lean or bulge forward) */
  z?: number;
}

/**
 * A body lofted through rounded-rectangle cross-sections, bottom to top: tapered
 * bags, towers, bottles with shoulders. Sections are joined smoothly; ends are capped.
 */
export function loftGeometry(sections0: LoftSection[], cornerSegs = 8, caps: { top?: boolean; bottom?: boolean } = {}, sub = 3): THREE.BufferGeometry {
  // smooth the profile: Catmull-Rom through the given sections, `sub` rings per span
  const sections: LoftSection[] = [];
  const S = sections0;
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  for (let j = 0; j < S.length - 1; j++) {
    const s0 = S[Math.max(0, j - 1)];
    const s1 = S[j];
    const s2 = S[j + 1];
    const s3 = S[Math.min(S.length - 1, j + 2)];
    const n = S.length === 2 ? 1 : sub;
    for (let q = 0; q < n; q++) {
      const t = q / n;
      const f = (k: 'y' | 'w' | 'd' | 'r') => cr(s0[k], s1[k], s2[k], s3[k], t);
      sections.push({ y: s1.y + (s2.y - s1.y) * t, w: f('w'), d: f('d'), r: Math.max(1e-5, f('r')), z: cr(s0.z ?? 0, s1.z ?? 0, s2.z ?? 0, s3.z ?? 0, t) });
    }
  }
  sections.push(S[S.length - 1]);
  // each ring: corners of `cornerSegs` steps joined by straight runs split into a few
  // steps, with the outward normal of every point known exactly
  const EDGE = 3;
  const ringPts = (s: LoftSection): { p: [number, number][]; n: [number, number][] } => {
    const p: [number, number][] = [];
    const n: [number, number][] = [];
    const r = Math.max(1e-5, Math.min(s.r, s.w / 2 - 1e-5, s.d / 2 - 1e-5));
    const hx = s.w / 2 - r;
    const hz = s.d / 2 - r;
    const zc = s.z ?? 0;
    const corners: [number, number, number][] = [
      [hx, hz, 0],
      [-hx, hz, Math.PI / 2],
      [-hx, -hz, Math.PI],
      [hx, -hz, (3 * Math.PI) / 2],
    ];
    corners.forEach(([ox, oz, a0], ci) => {
      for (let q = 0; q <= cornerSegs; q++) {
        const a = a0 + (q / cornerSegs) * (Math.PI / 2);
        p.push([ox + Math.cos(a) * r, zc + oz + Math.sin(a) * r]);
        n.push([Math.cos(a), Math.sin(a)]);
      }
      // straight run to the next corner
      const [nx, nz, na] = corners[(ci + 1) % 4];
      const a1 = a0 + Math.PI / 2;
      const from: [number, number] = [ox + Math.cos(a1) * r, zc + oz + Math.sin(a1) * r];
      const to: [number, number] = [nx + Math.cos(na) * r, zc + nz + Math.sin(na) * r];
      for (let e = 1; e < EDGE; e++) {
        const t = e / EDGE;
        p.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
        n.push([Math.cos(a1), Math.sin(a1)]);
      }
    });
    return { p, n };
  };
  const rings = sections.map(ringPts);
  const N = rings[0].p.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // u by arc length round the ring (so textures don't stretch on the flat sides), v by height
  rings.forEach((ring, j) => {
    const y = sections[j].y;
    let perim = 0;
    const acc = [0];
    for (let i = 1; i <= N; i++) {
      const [x0, z0] = ring.p[i - 1];
      const [x1, z1] = ring.p[i % N];
      perim += Math.hypot(x1 - x0, z1 - z0);
      acc.push(perim);
    }
    // the profile's slope here, from the neighbouring rings
    const jp = Math.min(rings.length - 1, j + 1);
    const jm = Math.max(0, j - 1);
    for (let i = 0; i <= N; i++) {
      const ii = i % N;
      const [x, z] = ring.p[ii];
      const [nx, nz] = ring.n[ii];
      const dy = sections[jp].y - sections[jm].y || 1e-6;
      const dOut = (rings[jp].p[ii][0] - rings[jm].p[ii][0]) * nx + (rings[jp].p[ii][1] - rings[jm].p[ii][1]) * nz;
      const ny = -dOut / dy;
      const len = Math.hypot(nx, ny, nz) || 1;
      pos.push(x, y, z);
      nor.push(nx / len, ny / len, nz / len);
      uv.push(acc[i] / perim, j / (rings.length - 1));
    }
  });
  const R = N + 1; // a seam column so u can run 0..1
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * R + i;
      const b = j * R + i + 1;
      const c = (j + 1) * R + i;
      const d = (j + 1) * R + i + 1;
      idx.push(a, c, b, b, c, d);
    }
  const cap = (j: number, up: boolean) => {
    const s = sections[j];
    const c = pos.length / 3;
    pos.push(0, s.y, s.z ?? 0);
    nor.push(0, up ? 1 : -1, 0);
    uv.push(0.5, 0.5);
    const start = pos.length / 3;
    for (const [x, z] of rings[j].p) {
      pos.push(x, s.y, z);
      nor.push(0, up ? 1 : -1, 0);
      uv.push(0.5 + x / (s.w || 1), 0.5 + (z - (s.z ?? 0)) / (s.d || 1));
    }
    for (let i = 0; i < N; i++) {
      const a = start + i;
      const b = start + ((i + 1) % N);
      if (up) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  };
  if (caps.bottom !== false) cap(0, false);
  if (caps.top !== false) cap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * A closed surface through a sequence of rings (each a closed loop of points, all with the
 * same count), capped at both ends: sweeps of varying cross-section such as a vertical
 * mouse, a grip or a handle. UVs run around (u) and along (v).
 */
export function ringsGeometry(rings: Vec3[][], caps: boolean | { top?: boolean; bottom?: boolean } = true): THREE.BufferGeometry {
  const capBottom = caps === true || (typeof caps === 'object' && caps.bottom !== false);
  const capTop = caps === true || (typeof caps === 'object' && caps.top !== false);
  const N = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rings.forEach((ring, j) =>
    ring.forEach(([x, y, z], i) => {
      pos.push(x, y, z);
      uv.push(i / N, j / (rings.length - 1));
    }),
  );
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i;
      const b = j * N + ((i + 1) % N);
      const c = (j + 1) * N + i;
      const d = (j + 1) * N + ((i + 1) % N);
      idx.push(a, b, c, b, d, c);
    }
  for (const [j, flip] of [
    [0, true],
    [rings.length - 1, false],
  ] as const) {
    if (j === 0 ? !capBottom : !capTop) continue;
    {
      const ring = rings[j];
      const cen = ring.reduce((acc, p) => [acc[0] + p[0] / N, acc[1] + p[1] / N, acc[2] + p[2] / N], [0, 0, 0]);
      const ci = pos.length / 3;
      pos.push(...cen);
      uv.push(0.5, j ? 1 : 0);
      for (let i = 0; i < N; i++) {
        const a = j * N + i;
        const b = j * N + ((i + 1) % N);
        if (flip) idx.push(ci, b, a);
        else idx.push(ci, a, b);
      }
    }
  }
  // face outward whichever way the rings run: a closed surface has positive signed volume
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A perforated or slotted vent grille (dark holes on transparent), tiled. */
export function grilleTexture(kind: 'holes' | 'slots' | 'hex', density = 24): THREE.Texture {
  return cached(`grille:${kind}:${density}`, () => {
    const S = 256;
    const [c, g] = makeCanvas(S);
    g.clearRect(0, 0, S, S);
    const step = S / density;
    g.fillStyle = 'rgba(8,8,10,0.92)';
    for (let y = 0; y < density; y++)
      for (let x = 0; x < density; x++) {
        const ox = kind === 'slots' ? 0 : (y % 2) * step * 0.5;
        if (kind === 'slots') {
          if (x % 4 !== 0) continue;
          roundRect(g, x * step + step * 0.3, y * step * 1 + step * 0.15, step * 3.2, step * 0.55, step * 0.27);
          g.fill();
        } else if (kind === 'hex') {
          g.beginPath();
          for (let a = 0; a < 6; a++) {
            const t = (a / 6) * Math.PI * 2 + Math.PI / 6;
            g.lineTo(x * step + ox + step / 2 + Math.cos(t) * step * 0.38, y * step + step / 2 + Math.sin(t) * step * 0.38);
          }
          g.closePath();
          g.fill();
        } else {
          g.beginPath();
          g.arc(x * step + ox + step / 2, y * step + step / 2, step * 0.3, 0, Math.PI * 2);
          g.fill();
        }
      }
    const t = canvasTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/* ───────────────────────── the kit ───────────────────────── */

export interface KitOpts {
  wear: number;
  seed: number;
  age: number;
  quality: 'high' | 'low';
  knockoff: boolean;
}

/**
 * A model-building context: creates materials (with wear), meshes and helpers, and
 * collects meshes into a root group.
 */
export class Kit {
  root = new THREE.Group();
  r: Rng;
  wear: number;
  seed: number;
  age: number;
  hq: boolean;
  knockoff: boolean;
  /** small detachable parts (buttons, keycaps, knobs) that can go missing */
  smallParts: THREE.Object3D[] = [];
  private matCache = new Map<string, THREE.Material>();

  constructor(o: KitOpts) {
    this.r = new Rng(o.seed);
    this.wear = o.wear;
    this.seed = o.seed;
    this.age = o.age;
    this.hq = o.quality === 'high';
    this.knockoff = o.knockoff;
  }

  get seg(): number {
    return this.hq ? 32 : 18;
  }

  private worn<T extends THREE.MeshStandardMaterial>(m: T, hex: string, kind: WearOpts['kind'], wearMul = 1): T {
    const w = Math.min(1, this.wear * wearMul);
    if (w > 0.015) {
      const { map, bump } = wearMaps(hex, { wear: w, seed: this.seed, kind, age: this.age }, this.hq ? 512 : 256);
      m.map = map;
      m.bumpMap = bump;
      m.bumpScale = 0.6 * w;
      m.color.set('#ffffff');
      m.roughness = Math.min(1, m.roughness + w * 0.25);
    }
    return m;
  }

  plastic(hex: string, rough = 0.42, opts: { wear?: number; clearcoat?: number } = {}): THREE.MeshStandardMaterial {
    const k = `p:${hex}:${rough}:${opts.wear ?? 1}:${opts.clearcoat ?? 0}`;
    return this.memo(k, () => {
      const m = opts.clearcoat
        ? new THREE.MeshPhysicalMaterial({ color: hex, roughness: this.knockoff ? Math.min(1, rough + 0.2) : rough, metalness: 0, clearcoat: opts.clearcoat, clearcoatRoughness: 0.15 })
        : new THREE.MeshStandardMaterial({ color: hex, roughness: this.knockoff ? Math.min(1, rough + 0.2) : rough, metalness: 0 });
      return this.worn(m, hex, 'plastic', opts.wear ?? 1);
    });
  }

  metal(hex: string, rough = 0.28, opts: { wear?: number } = {}): THREE.MeshStandardMaterial {
    return this.memo(`m:${hex}:${rough}:${opts.wear ?? 1}`, () =>
      this.worn(new THREE.MeshStandardMaterial({ color: hex, roughness: this.knockoff ? rough + 0.25 : rough, metalness: this.knockoff ? 0.5 : 1 }), hex, 'metal', opts.wear ?? 1),
    );
  }

  rubber(hex = '#1b1c1f', rough = 0.85): THREE.MeshStandardMaterial {
    return this.memo(`r:${hex}:${rough}`, () => this.worn(new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0 }), hex, 'rubber', 0.6));
  }

  leather(hex: string, rough = 0.6): THREE.MeshStandardMaterial {
    return this.memo(`le:${hex}:${rough}`, () => this.worn(new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0 }), hex, 'leather', 1.1));
  }

  fabric(hex: string, kind: Parameters<typeof fabricTexture>[1] = 'canvas'): THREE.MeshStandardMaterial {
    return this.memo(`fa:${hex}:${kind}`, () => {
      const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, map: fabricTexture(hex, kind, this.wear, this.seed) });
      return m;
    });
  }

  wood(hex: string, rough = 0.55): THREE.MeshStandardMaterial {
    return this.memo(`wd:${hex}:${rough}`, () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rough, metalness: 0, map: woodTexture(hex, this.seed, this.wear) }));
  }

  glass(tint = '#ffffff', opacity = 0.35, rough = 0.05): THREE.MeshPhysicalMaterial {
    return this.memo(
      `gl:${tint}:${opacity}:${rough}`,
      () => new THREE.MeshPhysicalMaterial({ color: tint, roughness: rough, metalness: 0, transparent: true, opacity, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false }),
    );
  }

  screen(kind: ScreenKind, accent: string, aspect: number, cracked = 0): THREE.MeshStandardMaterial {
    return this.memo(`sc:${kind}:${accent}:${aspect.toFixed(2)}:${cracked}`, () => {
      const map = screenTexture(kind, this.seed, accent, cracked, aspect);
      const on = kind !== 'off' && kind !== 'reader';
      // A lit display is dark glass that emits its picture. A dim diffuse base and a weak,
      // anti-glare reflection keep the key light and the studio's light panels from washing
      // it out head-on. E-ink and switched-off screens are glossy and reflect light instead.
      return new THREE.MeshPhysicalMaterial({
        color: on ? '#2b2b2b' : '#ffffff',
        map,
        emissive: on ? '#ffffff' : '#000000',
        emissiveMap: on ? map : null,
        emissiveIntensity: on ? 0.92 : 0,
        roughness: 0.12,
        metalness: 0,
        specularIntensity: on ? 0.35 : 1,
        clearcoat: on ? 0.3 : 1,
        clearcoatRoughness: 0.04 + this.wear * 0.3,
      });
    });
  }

  decal(text: string, o: LabelOpts = {}): THREE.MeshStandardMaterial {
    const label = this.knockoff ? misspell(text, this.seed) : text;
    return this.memo(
      `dc:${label}:${JSON.stringify(o)}`,
      () =>
        new THREE.MeshStandardMaterial({
          map: labelTexture(label, { transparent: true, ...o }),
          transparent: true,
          roughness: 0.4,
          metalness: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
    );
  }

  printed(text: string, o: LabelOpts = {}): THREE.MeshStandardMaterial {
    const label = this.knockoff ? misspell(text, this.seed) : text;
    return this.memo(`pr:${label}:${JSON.stringify(o)}`, () => {
      const base = labelTexture(label, o);
      const m = new THREE.MeshStandardMaterial({ map: base, roughness: 0.6, metalness: 0 });
      const w = Math.min(1, this.wear * 0.8);
      if (w > 0.015) {
        // keep the print: multiply grime, scuffs and yellowing (worn over white) on top of the label
        const { map: wm, bump } = wearMaps('#ffffff', { wear: w, seed: this.seed, kind: 'paper', age: this.age }, 256);
        m.map = cached(`prw:${label}:${JSON.stringify(o)}:${Math.round(w * 12)}:${this.seed % 6}:${Math.round(this.age * 4)}`, () => {
          const img = base.image as HTMLCanvasElement;
          const [c, g] = makeCanvas(img.width, img.height);
          g.drawImage(img, 0, 0);
          g.globalCompositeOperation = 'multiply';
          g.drawImage(wm.image as HTMLCanvasElement, 0, 0, img.width, img.height);
          return canvasTex(c);
        });
        m.bumpMap = bump;
        m.bumpScale = 0.6 * w;
        m.roughness = Math.min(1, 0.6 + w * 0.25);
      }
      return m;
    });
  }

  textured(tex: THREE.Texture, rough = 0.6, metal = 0): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: metal });
  }

  memo<T extends THREE.Material>(k: string, make: () => T): T {
    let m = this.matCache.get(k) as T | undefined;
    if (!m) {
      m = make();
      this.matCache.set(k, m);
    }
    return m;
  }

  /* geometry helpers ------------------------------------------------- */

  add(geo: THREE.BufferGeometry, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent: THREE.Object3D = this.root, scale?: Vec3): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  box(w: number, h: number, d: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], radius = 0, rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D): THREE.Mesh {
    const r = Math.min(radius, w / 2 - 1e-5, h / 2 - 1e-5, d / 2 - 1e-5);
    const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, this.hq ? 4 : 2, Math.max(0, r)) : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, mat, pos, rot, parent);
  }

  cyl(rTop: number, rBot: number, h: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], seg = this.seg, parent?: THREE.Object3D, open = false): THREE.Mesh {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), mat, pos, rot, parent);
  }

  sphere(r: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], scale?: Vec3, parent?: THREE.Object3D): THREE.Mesh {
    return this.add(new THREE.SphereGeometry(r, this.seg, Math.round(this.seg * 0.75)), mat, pos, [0, 0, 0], parent, scale);
  }

  torus(R: number, r: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], arc = Math.PI * 2, parent?: THREE.Object3D): THREE.Mesh {
    return this.add(new THREE.TorusGeometry(R, r, Math.max(8, this.seg / 2), this.seg * 2, arc), mat, pos, rot, parent);
  }

  capsule(r: number, len: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D): THREE.Mesh {
    return this.add(new THREE.CapsuleGeometry(r, len, 6, this.seg), mat, pos, rot, parent);
  }

  lathe(profile: [number, number][], mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D): THREE.Mesh {
    const pts = profile.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y));
    return this.add(new THREE.LatheGeometry(pts, this.seg * 2), mat, pos, rot, parent);
  }

  /** Extrude a 2D outline (points in XY) along Z with a bevel. */
  extrude(
    outline: [number, number][],
    depth: number,
    mat: THREE.Material,
    pos: Vec3 = [0, 0, 0],
    rot: Vec3 = [0, 0, 0],
    bevel = 0.002,
    parent?: THREE.Object3D,
    holes: [number, number][][] = [],
  ): THREE.Mesh {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: this.hq ? 3 : 1, curveSegments: this.hq ? 24 : 10 });
    geo.translate(0, 0, -depth / 2);
    return this.add(geo, mat, pos, rot, parent);
  }

  /** Smooth closed outline from control points (Catmull-Rom). */
  smooth(points: [number, number][], n = 64): [number, number][] {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      true,
      'centripetal',
    );
    return curve.getPoints(n).map((v) => [v.x, v.y] as [number, number]);
  }

  tube(points: Vec3[], radius: number, mat: THREE.Material, closed = false, parent?: THREE.Object3D): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      closed,
    );
    return this.add(new THREE.TubeGeometry(curve, this.hq ? 64 : 24, radius, this.hq ? 10 : 6, closed), mat, [0, 0, 0], [0, 0, 0], parent);
  }

  plane(w: number, h: number, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D): THREE.Mesh {
    const m = this.add(new THREE.PlaneGeometry(w, h), mat, pos, rot, parent);
    m.castShadow = false;
    return m;
  }

  /** Domed organic shell over a footprint outline in XZ (see shellGeometry). */
  shell(outline: [number, number][], o: ShellOpts, mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D, scale?: Vec3): THREE.Mesh {
    return this.add(shellGeometry(outline, { rings: this.hq ? 22 : 12, ...o }), mat, pos, rot, parent, scale);
  }

  /** Closed surface through a sequence of equal-count rings (see ringsGeometry). */
  rings(rings: Vec3[][], mat: THREE.Material, caps: boolean | { top?: boolean; bottom?: boolean } = true, parent?: THREE.Object3D): THREE.Mesh {
    return this.add(ringsGeometry(rings, caps), mat, [0, 0, 0], [0, 0, 0], parent);
  }

  /** Body lofted through rounded-rectangle sections (see loftGeometry). */
  loft(sections: LoftSection[], mat: THREE.Material, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent?: THREE.Object3D, caps: { top?: boolean; bottom?: boolean } = {}): THREE.Mesh {
    return this.add(loftGeometry(sections, this.hq ? 8 : 4, caps, this.hq ? 4 : 2), mat, pos, rot, parent);
  }

  /**
   * Height of a mesh's top surface at (x, z), in the mesh's parent space: for laying
   * seams, buttons and decals onto curved shells. Falls back to `fallback` off the mesh.
   */
  surfaceY(mesh: THREE.Mesh, x: number, z: number, fallback = 0): number {
    mesh.updateMatrix();
    const inv = mesh.matrix.clone().invert();
    const o = new THREE.Vector3(x, 10, z).applyMatrix4(inv);
    const dir = new THREE.Vector3(0, -1, 0).transformDirection(inv);
    const ray = new THREE.Raycaster(o, dir);
    const geo = mesh.geometry;
    const probe = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const hit = ray.intersectObject(probe, false)[0];
    if (!hit) return fallback;
    return hit.point.applyMatrix4(mesh.matrix).y;
  }

  /** Upward surface normal of a mesh's top at (x, z), by finite differences of surfaceY. */
  surfaceNormal(mesh: THREE.Mesh, x: number, z: number, h = 0.0015): THREE.Vector3 {
    const y0 = this.surfaceY(mesh, x, z);
    const yz1 = this.surfaceY(mesh, x, z + h, y0);
    const yz0 = this.surfaceY(mesh, x, z - h, y0);
    const yx1 = this.surfaceY(mesh, x + h, z, y0);
    const yx0 = this.surfaceY(mesh, x - h, z, y0);
    return new THREE.Vector3(-(yx1 - yx0) / (2 * h), 1, -(yz1 - yz0) / (2 * h)).normalize();
  }

  /**
   * Sit an object on a mesh's top surface at (x, z): its local +y follows the surface
   * normal, `spin` turns it about that normal, `lift` raises it off the surface.
   */
  place<T extends THREE.Object3D>(mesh: THREE.Mesh, obj: T, x: number, z: number, lift = 0, spin = 0): T {
    const n = this.surfaceNormal(mesh, x, z);
    const y = this.surfaceY(mesh, x, z);
    obj.position.set(x, y, z).addScaledVector(n, lift);
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin));
    return obj;
  }

  /** A flat decal plane facing +y (for place()). */
  flat(w: number, d: number, mat: THREE.Material, parent: THREE.Object3D = this.root): THREE.Mesh {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const m = this.add(g, mat, [0, 0, 0], [0, 0, 0], parent);
    m.castShadow = false;
    return m;
  }

  /** A seam or groove line laid along a mesh's top surface through (x, z) points. */
  seam(mesh: THREE.Mesh, pts: [number, number][], radius: number, mat: THREE.Material, lift = 0, parent?: THREE.Object3D): THREE.Mesh {
    const path: Vec3[] = pts.map(([x, z]) => [x, this.surfaceY(mesh, x, z) + lift, z]);
    return this.tube(path, radius, mat, false, parent);
  }

  /** A vent grille decal: tiled holes over whatever surface it sits on. */
  grille(kind: Parameters<typeof grilleTexture>[0], w: number, h: number, cell: number): THREE.MeshStandardMaterial {
    return this.memo(`gr:${kind}:${w.toFixed(3)}:${h.toFixed(3)}:${cell.toFixed(4)}`, () => {
      const density = kind === 'slots' ? 16 : 24;
      const t = grilleTexture(kind, density).clone();
      t.needsUpdate = true;
      t.repeat.set(w / (cell * density), h / (cell * density));
      return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    });
  }

  /** Register a part that may be missing on worn/for-parts units. */
  part<T extends THREE.Object3D>(o: T): T {
    this.smallParts.push(o);
    return o;
  }

  group(pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], parent: THREE.Object3D = this.root): THREE.Group {
    const g = new THREE.Group();
    g.position.set(...pos);
    g.rotation.set(...rot);
    parent.add(g);
    return g;
  }
}

/** Counterfeits get subtly wrong branding. */
export function misspell(text: string, seed: number): string {
  if (text.length < 3) return text;
  const r = new Rng(seed + 404);
  const swaps: [RegExp, string][] = [
    [/o/i, '0'],
    [/a/i, 'e'],
    [/e/i, 'a'],
    [/i/i, 'l'],
    [/s/i, 'z'],
    [/n/i, 'm'],
  ];
  for (let k = 0; k < swaps.length; k++) {
    const [re, rep] = swaps[(k + r.int(0, 5)) % swaps.length];
    if (re.test(text.slice(1))) return text[0] + text.slice(1).replace(re, rep);
  }
  return text + text[text.length - 1];
}
