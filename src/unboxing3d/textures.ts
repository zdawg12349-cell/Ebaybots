import * as THREE from 'three';
import { Rng } from '../lib/rng';
import { makeCanvas, roundRect } from '../models3d/kit';

/*
 * Canvas textures for the unboxing scene: corrugated cardboard (fresh or reused), the
 * carrier shipping label, packing tape, retail box artwork, bubble wrap and newspaper.
 * All drawn locally; nothing is downloaded.
 */

function tex(c: HTMLCanvasElement | OffscreenCanvas, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, THREE.Texture>();
function memo(key: string, make: () => THREE.Texture): THREE.Texture {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

/** Kraft cardboard: fibres, faint corrugation, edge grime. `marks` adds old-box history. */
export function cardboardTexture(
  seed: number,
  o: {
    reused?: boolean;
    print?: 'arrows' | 'logo' | null;
    fragile?: boolean;
    shade?: number;
  } = {},
): THREE.Texture {
  const key = `cb:${seed % 9}:${o.reused ? 1 : 0}:${o.print ?? ''}:${o.fragile ? 1 : 0}:${o.shade ?? 0}`;
  return memo(key, () => {
    const res = 512;
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed * 31 + 7);
    const base = o.shade ? `hsl(31, 42%, ${52 - o.shade * 8}%)` : 'hsl(31, 44%, 55%)';
    g.fillStyle = base;
    g.fillRect(0, 0, res, res);
    // corrugation flutes show faintly through the liner
    for (let x = 0; x < res; x += 7) {
      g.fillStyle = `rgba(80,50,20,${0.035 + (x % 14 === 0 ? 0.02 : 0)})`;
      g.fillRect(x, 0, 3, res);
    }
    // fibres and specks
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = r.chance(0.5) ? `rgba(70,40,15,${r.float(0.05, 0.16)})` : `rgba(255,235,200,${r.float(0.05, 0.14)})`;
      const x = r.float(0, res);
      const y = r.float(0, res);
      g.fillRect(x, y, r.float(1, 5), r.float(0.6, 1.6));
    }
    // edge grime
    const grd = g.createRadialGradient(res / 2, res / 2, res * 0.3, res / 2, res / 2, res * 0.75);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, `rgba(60,35,10,${o.reused ? 0.32 : 0.16})`);
    g.fillStyle = grd;
    g.fillRect(0, 0, res, res);
    if (o.print === 'arrows') {
      g.strokeStyle = 'rgba(40,30,25,0.75)';
      g.fillStyle = 'rgba(40,30,25,0.75)';
      g.lineWidth = 8;
      for (const dx of [-36, 36]) {
        const x = res / 2 + dx;
        g.beginPath();
        g.moveTo(x, res * 0.62);
        g.lineTo(x, res * 0.4);
        g.stroke();
        g.beginPath();
        g.moveTo(x - 18, res * 0.42);
        g.lineTo(x, res * 0.34);
        g.lineTo(x + 18, res * 0.42);
        g.fill();
      }
      g.font = '800 26px Inter, Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('THIS SIDE UP', res / 2, res * 0.7);
    }
    if (o.print === 'logo') {
      g.fillStyle = 'rgba(30,30,30,0.7)';
      g.font = '900 54px Inter, Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('BotPost', res / 2, res * 0.52);
      g.font = '700 20px Inter, Arial, sans-serif';
      g.fillText('PRIORITY · SHIPPING SUPPLIES', res / 2, res * 0.6);
    }
    if (o.fragile) {
      g.save();
      g.translate(res * 0.72, res * 0.25);
      g.rotate(-0.12);
      g.fillStyle = '#d7263d';
      roundRect(g, -90, -34, 180, 68, 8);
      g.fill();
      g.fillStyle = '#fff';
      g.font = '900 34px Inter, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('FRAGILE', 0, -2);
      g.font = '700 12px Inter, Arial, sans-serif';
      g.fillText('HANDLE WITH CARE', 0, 22);
      g.restore();
    }
    if (o.reused) {
      // an old label, peeled and crossed out in marker
      g.save();
      g.translate(res * 0.33, res * 0.68);
      g.rotate(r.float(-0.2, 0.2));
      g.fillStyle = 'rgba(245,242,232,0.85)';
      g.fillRect(-90, -55, 180, 110);
      g.fillStyle = 'rgba(30,30,30,0.35)';
      for (let i = 0; i < 6; i++) g.fillRect(-75, -40 + i * 15, r.float(60, 150), 6);
      g.restore();
      g.strokeStyle = 'rgba(10,10,10,0.85)';
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(res * 0.15, res * 0.55);
      g.lineTo(res * 0.52, res * 0.82);
      g.moveTo(res * 0.52, res * 0.55);
      g.lineTo(res * 0.15, res * 0.82);
      g.stroke();
      g.fillStyle = 'rgba(40,25,10,0.55)';
      g.font = '900 64px Georgia, serif';
      g.textAlign = 'center';
      g.fillText(r.pick(['GRANDE FARMS', 'PAPER TOWELS', 'DISH SOAP 12CT', 'SUNNY CITRUS']), res * 0.5, res * 0.28);
    }
    return tex(c);
  });
}

/** The carrier label: from/to, service, barcode and tracking number. */
export function shippingLabelTexture(o: { carrier: string; tracking: string; from: string; to: string; toName: string; weight: string; priority: boolean }): THREE.Texture {
  return memo(`lab:${o.tracking}:${o.toName}`, () => {
    const w = 600;
    const h = 400;
    const [c, g] = makeCanvas(w, h);
    g.fillStyle = '#fbfbf8';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#111';
    g.lineWidth = 4;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#111';
    g.fillRect(6, 6, 110, 92);
    g.fillStyle = '#fff';
    g.font = '900 64px Inter, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(o.priority ? 'P' : 'G', 61, 54);
    g.fillStyle = '#111';
    g.textAlign = 'left';
    g.font = '900 30px Inter, Arial, sans-serif';
    g.fillText(o.carrier.toUpperCase(), 132, 36);
    g.font = '700 18px Inter, Arial, sans-serif';
    g.fillText(o.priority ? 'PRIORITY · SIMULATED POSTAGE' : 'GROUND · SIMULATED POSTAGE', 132, 66);
    g.fillText(o.weight, 132, 88);
    g.fillRect(6, 104, w - 12, 3);
    g.font = '700 15px Inter, Arial, sans-serif';
    g.fillText('FROM', 20, 126);
    g.font = '600 18px Inter, Arial, sans-serif';
    g.fillText(o.from, 20, 148);
    g.font = '700 15px Inter, Arial, sans-serif';
    g.fillText('SHIP TO', 20, 184);
    g.font = '800 26px Inter, Arial, sans-serif';
    g.fillText(o.toName, 20, 212);
    g.font = '600 20px Inter, Arial, sans-serif';
    g.fillText(o.to, 20, 240);
    g.fillRect(6, 262, w - 12, 3);
    // barcode
    const r = new Rng(o.tracking.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0);
    let x = 40;
    while (x < w - 40) {
      const bw = r.int(1, 4) * 2;
      g.fillRect(x, 278, bw, 78);
      x += bw + r.int(1, 3) * 2;
    }
    g.font = '700 18px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.fillText(o.tracking.replace(/(.{4})/g, '$1 ').trim(), w / 2, 374);
    return tex(c);
  });
}

/** Packing tape: clear-ish tan, or branded / FRAGILE tape. Repeats along U. */
export function tapeTexture(kind: 'plain' | 'brand' | 'fragile' | 'pull'): THREE.Texture {
  return memo(`tape:${kind}`, () => {
    const w = 256;
    const h = 64;
    const [c, g] = makeCanvas(w, h);
    g.fillStyle = kind === 'fragile' ? '#e8e3d6' : kind === 'brand' ? '#1e9e8f' : kind === 'pull' ? '#e4572e' : '#d9b77d';
    g.fillRect(0, 0, w, h);
    // stretch lines
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(255,255,255,${0.04 + (i % 3) * 0.02})`;
      g.fillRect(0, (i / 14) * h, w, 1.5);
    }
    if (kind !== 'plain') {
      g.fillStyle = kind === 'fragile' ? '#c81d25' : '#ffffff';
      g.font = `900 ${kind === 'pull' ? 30 : 26}px Inter, Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(kind === 'fragile' ? 'FRAGILE' : kind === 'brand' ? 'BotBay' : 'PULL ▸', w / 2, h / 2 + 1);
    }
    const t = tex(c);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}

/** Retail box artwork for one face. */
export function retailTexture(o: { brand: string; model: string; face: 'top' | 'front' | 'side'; primary: string; accent: string; dark: boolean; knockoff: boolean; seed: number }): THREE.Texture {
  return memo(`rt:${o.brand}:${o.model}:${o.face}:${o.primary}:${o.dark}:${o.knockoff}`, () => {
    const w = 1024;
    const h = o.face === 'side' ? 384 : 768;
    const [c, g] = makeCanvas(w, h);
    const bg = o.dark ? '#16181d' : '#f6f6f3';
    const fg = o.dark ? '#ffffff' : '#15171c';
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const r = new Rng(o.seed);
    // accent swoosh band
    g.fillStyle = o.accent;
    g.globalAlpha = 0.9;
    g.beginPath();
    g.moveTo(0, h * 0.82);
    g.bezierCurveTo(w * 0.3, h * 0.7, w * 0.7, h * 0.95, w, h * 0.78);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const brand = o.brand.toUpperCase();
    if (o.face === 'side') {
      g.font = `${o.knockoff ? 600 : 900} 92px Inter, Arial, sans-serif`;
      g.fillText(brand, w / 2, h * 0.36);
      g.font = '600 40px Inter, Arial, sans-serif';
      g.globalAlpha = 0.8;
      g.fillText(o.model, w / 2, h * 0.62);
      g.globalAlpha = 1;
    } else {
      // product "photo": a soft rounded silhouette in the product color
      if (o.face === 'front') {
        const grd = g.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.45, h * 0.4);
        grd.addColorStop(0, o.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        g.fillStyle = o.primary;
        roundRect(g, w * 0.32, h * 0.2, w * 0.36, h * 0.46, 46);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.25)';
        roundRect(g, w * 0.35, h * 0.23, w * 0.12, h * 0.4, 30);
        g.fill();
        g.fillStyle = fg;
      }
      g.font = `${o.knockoff ? 600 : 900} ${o.face === 'top' ? 130 : 84}px Inter, Arial, sans-serif`;
      g.fillText(brand, w / 2, o.face === 'top' ? h * 0.4 : h * 0.1);
      g.font = '600 46px Inter, Arial, sans-serif';
      g.globalAlpha = 0.85;
      g.fillText(o.model, w / 2, o.face === 'top' ? h * 0.58 : h * 0.74);
      g.globalAlpha = 1;
    }
    if (o.knockoff) {
      // cheap print: misregistered colour layer and a blurry halo
      g.globalAlpha = 0.25;
      g.fillStyle = '#ff2a6d';
      g.font = '600 92px Inter, Arial, sans-serif';
      g.fillText(brand, w / 2 + 5, (o.face === 'top' ? h * 0.4 : o.face === 'side' ? h * 0.36 : h * 0.1) + 4);
      g.globalAlpha = 1;
    }
    if (o.face === 'side') {
      // barcode sticker
      g.fillStyle = '#fff';
      g.fillRect(w * 0.78, h * 0.68, w * 0.18, h * 0.26);
      g.fillStyle = '#000';
      let x = w * 0.79;
      while (x < w * 0.95) {
        const bw = r.int(1, 3) * 2;
        g.fillRect(x, h * 0.71, bw, h * 0.17);
        x += bw + r.int(1, 2) * 2;
      }
    }
    return tex(c);
  });
}

/** Bubble wrap: translucent bubbles on a clear sheet (alpha in the texture). */
export function bubbleTexture(): THREE.Texture {
  return memo('bubble', () => {
    const res = 256;
    const [c, g] = makeCanvas(res);
    g.clearRect(0, 0, res, res);
    g.fillStyle = 'rgba(220,235,245,0.25)';
    g.fillRect(0, 0, res, res);
    const step = 32;
    for (let y = 0; y < res + step; y += step * 0.866) {
      const row = Math.round(y / (step * 0.866));
      for (let x = row % 2 ? step / 2 : 0; x < res + step; x += step) {
        const grd = g.createRadialGradient(x - 4, y - 4, 1, x, y, 13);
        grd.addColorStop(0, 'rgba(255,255,255,0.9)');
        grd.addColorStop(0.5, 'rgba(225,240,250,0.35)');
        grd.addColorStop(1, 'rgba(190,215,230,0.55)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, 12, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = tex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** Crumpled packing paper: plain kraft or newsprint. */
export function paperTexture(kind: 'kraft' | 'news', seed: number): THREE.Texture {
  return memo(`paper:${kind}:${seed % 4}`, () => {
    const res = 256;
    const [c, g] = makeCanvas(res);
    const r = new Rng(seed + 3);
    g.fillStyle = kind === 'kraft' ? '#c9a274' : '#e9e6dc';
    g.fillRect(0, 0, res, res);
    if (kind === 'news') {
      g.fillStyle = 'rgba(30,30,30,0.55)';
      for (let col = 0; col < 3; col++)
        for (let y = 10; y < res; y += 7) {
          if (r.chance(0.08)) continue;
          g.fillRect(8 + col * 84, y, r.float(40, 76), 3);
        }
      g.font = '900 30px Georgia, serif';
      g.fillText('THE DAILY BOT', 10, 36);
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(0,0,0,${r.float(0.03, 0.08)})`;
      g.lineWidth = r.float(0.5, 2);
      g.beginPath();
      g.moveTo(r.float(0, res), r.float(0, res));
      g.lineTo(r.float(0, res), r.float(0, res));
      g.stroke();
    }
    return tex(c);
  });
}

/** Soft round sprite for dust and sparkles. */
export function softDotTexture(): THREE.Texture {
  return memo('dot', () => {
    const res = 64;
    const [c, g] = makeCanvas(res);
    const grd = g.createRadialGradient(res / 2, res / 2, 0, res / 2, res / 2, res / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, res, res);
    return tex(c);
  });
}

/** A four-point star sprite for the reveal sparkle. */
export function starTexture(): THREE.Texture {
  return memo('star', () => {
    const res = 64;
    const [c, g] = makeCanvas(res);
    g.translate(res / 2, res / 2);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, res / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rr = i % 2 ? 5 : res / 2;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.fill();
    return tex(c);
  });
}

/**
 * A tileable walnut desk: five planks per tile, grain that wraps seamlessly. One tile
 * covers DESK_TILE_M metres, so the grain stays true to scale whatever the box size.
 */
export const DESK_TILE_M = 0.6;
export function deskTexture(): THREE.Texture {
  return memo('desk', () => {
    const res = 1024;
    const [c, g] = makeCanvas(res);
    const r = new Rng(4242);
    const planks = 5;
    const ph = res / planks;
    for (let i = 0; i < planks; i++) {
      const l = r.float(25, 33);
      g.fillStyle = `hsl(${r.float(22, 28)}, ${r.float(34, 44)}%, ${l}%)`;
      g.fillRect(0, i * ph, res, ph);
      // grain: periodic in x so the tile wraps without a seam
      for (let k = 0; k < 46; k++) {
        const y0 = i * ph + r.float(2, ph - 2);
        const amp = r.float(1, 6);
        const f = Math.round(r.float(1, 4));
        const phs = r.float(0, Math.PI * 2);
        g.strokeStyle = k % 4 ? `rgba(25,12,4,${r.float(0.06, 0.18)})` : `rgba(255,230,190,${r.float(0.04, 0.09)})`;
        g.lineWidth = r.float(0.8, 3);
        g.beginPath();
        for (let x = 0; x <= res; x += 8) {
          const y = y0 + Math.sin((x / res) * Math.PI * 2 * f + phs) * amp;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      // a knot now and then
      if (r.chance(0.5)) {
        const kx = r.float(60, res - 60);
        const ky = i * ph + ph / 2;
        for (let k = 0; k < 6; k++) {
          g.strokeStyle = `rgba(30,15,5,${0.12 + k * 0.03})`;
          g.lineWidth = 1.5;
          g.beginPath();
          g.ellipse(kx, ky, 26 - k * 4, 9 - k * 1.3, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // plank seam
      g.fillStyle = 'rgba(15,8,3,0.55)';
      g.fillRect(0, i * ph, res, 2);
    }
    // satin finish sheen
    const grd = g.createLinearGradient(0, 0, res, res);
    grd.addColorStop(0, 'rgba(255,255,255,0.03)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0)');
    grd.addColorStop(1, 'rgba(255,255,255,0.03)');
    g.fillStyle = grd;
    g.fillRect(0, 0, res, res);
    const t = tex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** The back of a rolled poster: off-white paper with the print's colours peeking at the edge. */
export function rollTexture(seed: number): THREE.Texture {
  return memo(`roll:${seed % 6}`, () => {
    const w = 512;
    const h = 256;
    const [c, g] = makeCanvas(w, h);
    const r = new Rng(seed);
    g.fillStyle = '#f3efe6';
    g.fillRect(0, 0, w, h);
    // the spiral edge of the print showing through
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `hsla(${r.float(0, 360)}, 55%, 60%, 0.5)`;
      g.fillRect(0, (i / 5) * h, w * 0.04, h / 5);
    }
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(0,0,0,${r.float(0.02, 0.05)})`;
      g.lineWidth = r.float(0.5, 1.5);
      g.beginPath();
      const y = r.float(0, h);
      g.moveTo(0, y);
      g.lineTo(w, y + r.float(-6, 6));
      g.stroke();
    }
    return tex(c);
  });
}
