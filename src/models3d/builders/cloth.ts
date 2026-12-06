import * as THREE from 'three';
import { cached, fabricTexture, makeCanvas, misspell } from '../kit';
import { luminance, mixHex } from '../../catalog/colors';
import { Rng } from '../../lib/rng';
import type { BuildCtx } from '../types';

/*
 * Garments: tees, hoodies, crewnecks, jackets and pants.
 *
 * A garment is one soft "cloth" mesh: a finely subdivided sheet that is cut to the
 * garment's outline with an alpha mask and lofted from 0 at the outline to a padded
 * thickness inside (plus wrinkles, quilting, pockets and a hood), so it shades like
 * fabric instead of reading as a flat cut-out. Seams, ribbing, collars, zips,
 * pockets, prints, labels and wear are painted into one texture in the same
 * coordinates as the outline.
 *
 * Coordinates: outlines are drawn in "photo" space, x to the right and y up toward
 * the neck / waistband, in metres. The mesh maps (x, y) to world (x, height, -y), so
 * the neck points away from a camera standing in front of the item.
 */

type P = [number, number];
type FabricKind = 'knit' | 'denim' | 'canvas' | 'fleece' | 'mesh' | 'felt';

/* ───────────────────────── outline helpers ───────────────────────── */

/** Subdivide every edge to at most `step`, then round the corners with one Chaikin pass. */
function soften(poly: P[], step = 0.02): P[] {
  const pts: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  const out: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}

/** Smooth open curve through control points. */
function curve(pts: P[], n = 16): P[] {
  const c = new THREE.CatmullRomCurve3(
    pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  return c.getPoints(n).map((v) => [v.x, v.y] as P);
}

/** Close a right half (from a point on x=0, counter-clockwise, to a point on x=0) with its mirror image. */
function mirror(right: P[]): P[] {
  return [
    ...right,
    ...right
      .slice(1, -1)
      .reverse()
      .map(([x, y]) => [-x, y] as P),
  ];
}

const flipX = (pts: P[]): P[] => pts.map(([x, y]) => [-x, y] as P);

function bounds(poly: P[]) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const [x, y] of poly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

function inside(poly: P[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function edgeDist(poly: P[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const bx = poly[i][0] - ax;
    const by = poly[i][1] - ay;
    const len2 = bx * bx + by * by || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / len2));
    const dx = x - (ax + bx * t);
    const dy = y - (ay + by * t);
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const add = (a: P, b: P, s = 1): P => [a[0] + b[0] * s, a[1] + b[1] * s];
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/* ───────────────────────── painting ───────────────────────── */

interface Painter {
  g: CanvasRenderingContext2D;
  /** pixels per metre */
  s: number;
  X(x: number): number;
  Y(y: number): number;
  path(pts: P[], close?: boolean): void;
}

function painter(g: CanvasRenderingContext2D, s: number, minX: number, maxY: number): Painter {
  return {
    g,
    s,
    X: (x) => (x - minX) * s,
    Y: (y) => (maxY - y) * s,
    path(pts, close = false) {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo((x - minX) * s, (maxY - y) * s) : g.moveTo((x - minX) * s, (maxY - y) * s)));
      if (close) g.closePath();
    },
  };
}

const shade = (hex: string, a: number) => mixHex(hex, '#000000', a);
const tint = (hex: string, a: number) => mixHex(hex, '#ffffff', a);
const isLight = (hex: string) => luminance(hex) > 0.5;

/** Colours derived from the fabric colour so details read on any shade. */
function palette(base: string) {
  const light = isLight(base);
  return {
    base,
    rib: light ? shade(base, 0.07) : tint(base, 0.05),
    inner: shade(base, light ? 0.22 : 0.35),
    seam: light ? 'rgba(0,0,0,0.20)' : 'rgba(0,0,0,0.5)',
    seamHi: light ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.10)',
    stitch: light ? shade(base, 0.28) : tint(base, 0.22),
    ink: luminance(base) > 0.55 ? '#1b1b1d' : '#f3efe6',
    ribLine: light ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.08)',
    ribDark: light ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.35)',
  };
}
type Pal = ReturnType<typeof palette>;

function stroke(p: Painter, pts: P[], color: string, width: number, close = false, dash?: number) {
  const { g, s } = p;
  g.save();
  if (dash) g.setLineDash([dash * s, dash * 0.65 * s]);
  g.lineWidth = Math.max(1, width * s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = color;
  p.path(pts, close);
  g.stroke();
  g.restore();
}

/** A sewn seam: a soft groove with a highlight, optionally top-stitched. */
function seam(p: Pal, pt: Painter, pts: P[], close = false, stitchOffset = 0, stitchColor?: string) {
  stroke(pt, pts, p.seam, 0.0022, close);
  stroke(
    pt,
    pts.map(([x, y]) => [x + 0.0012, y - 0.0012] as P),
    p.seamHi,
    0.0008,
    close,
  );
  if (stitchOffset) {
    stroke(
      pt,
      pts.map(([x, y]) => [x, y - stitchOffset] as P),
      stitchColor ?? p.stitch,
      0.0011,
      close,
      0.005,
    );
  }
}

function stitch(p: Painter, pts: P[], color: string, close = false) {
  stroke(p, pts, color, 0.0011, close, 0.0055);
}

/** A ribbed band (collars, cuffs, waistbands): filled, with fine ribs running along `dir`. */
function rib(pal: Pal, p: Painter, poly: P[], dir: P, fill = pal.rib, spacing = 0.0042) {
  const { g } = p;
  g.save();
  p.path(poly, true);
  g.fillStyle = fill;
  g.fill();
  g.clip();
  const b = bounds(poly);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const ext = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
  const n: P = [-dir[1], dir[0]];
  for (let t = -ext / 2; t <= ext / 2; t += spacing) {
    const o: P = [cx + n[0] * t, cy + n[1] * t];
    stroke(p, [add(o, dir, -ext), add(o, dir, ext)], pal.ribLine, spacing * 0.42);
  }
  g.restore();
  // soft shadow where the band meets the body
  stroke(p, poly, pal.ribDark, 0.002, true);
}

/** Fill the whole canvas with the woven/knitted fabric pattern. */
function weave(p: Painter, w: number, h: number, hex: string, kind: FabricKind | 'leather' | 'nylon', seed: number) {
  const { g } = p;
  g.fillStyle = hex;
  g.fillRect(0, 0, w, h);
  if (kind === 'leather' || kind === 'nylon') {
    const r = new Rng(seed + 17);
    const n = Math.round((w * h) / (kind === 'leather' ? 90 : 160));
    for (let i = 0; i < n; i++) {
      g.fillStyle = r.chance(0.5) ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.035)';
      g.fillRect(r.float(0, w), r.float(0, h), r.float(0.8, 2.2), r.float(0.8, 2.2));
    }
    if (kind === 'leather') {
      g.lineWidth = 1;
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = `rgba(0,0,0,${r.float(0.04, 0.09)})`;
        g.beginPath();
        const x = r.float(0, w);
        const y = r.float(0, h);
        g.moveTo(x, y);
        g.bezierCurveTo(x + r.float(-40, 40), y + r.float(-20, 20), x + r.float(-60, 60), y + r.float(-30, 30), x + r.float(-90, 90), y + r.float(-40, 40));
        g.stroke();
      }
    }
    return;
  }
  const tile = fabricTexture(hex, kind, 0, seed).image as CanvasImageSource;
  const size = Math.max(112, 0.1 * p.s);
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) g.drawImage(tile, x, y, size, size);
}

/** Pilling, fading, stains and frayed holes for worn garments. */
function wearPaint(p: Painter, w: number, h: number, base: string, wear: number, seed: number, holes: Hole[], leather = false) {
  if (wear < 0.05) return;
  const { g, s } = p;
  const r = new Rng(seed + 991);
  if (leather) {
    // leather scuffs and creases rather than fading or pilling
    for (let i = 0; i < Math.round(wear * 60); i++) {
      const x = r.float(0, w);
      const y = r.float(0, h);
      g.strokeStyle = `rgba(255,255,255,${r.float(0.04, 0.12) * wear})`;
      g.lineWidth = r.float(1, 3);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + r.float(-30, 30), y + r.float(-10, 10), x + r.float(-50, 50), y + r.float(-12, 12));
      g.stroke();
    }
    return;
  }
  // overall fade toward a washed-out tint
  g.fillStyle = mixHex(tint(base, 0.35), '#9a9a9a', 0.25);
  g.globalAlpha = Math.min(0.3, wear * 0.3);
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;
  // pilling
  const pills = Math.round((wear * (w * h)) / 420);
  for (let i = 0; i < pills; i++) {
    g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    const rad = r.float(0.5, 1.1);
    g.beginPath();
    g.arc(r.float(0, w), r.float(0, h), rad, 0, Math.PI * 2);
    g.fill();
  }
  // stains
  const stains = Math.floor(wear * 4.5);
  for (let i = 0; i < stains; i++) {
    const x = r.float(w * 0.2, w * 0.8);
    const y = r.float(h * 0.25, h * 0.85);
    const rad = r.float(0.012, 0.045) * s;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const col = r.pick(['120,92,46', '96,74,52', '150,120,60']);
    grd.addColorStop(0, `rgba(${col},${0.32 * wear})`);
    grd.addColorStop(0.7, `rgba(${col},${0.2 * wear})`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, y, rad, rad * r.float(0.6, 1), r.float(0, Math.PI), 0, Math.PI * 2);
    g.fill();
  }
  // frayed rims around holes (the holes themselves are cut by the alpha mask)
  for (const ho of holes) {
    g.save();
    g.translate(p.X(ho.x), p.Y(ho.y));
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      const rr = ho.r * s * (1 + r.float(0.1, 0.5));
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(Math.cos(a) * ho.r * s * 0.9, Math.sin(a) * ho.r * s * 0.9);
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      g.stroke();
    }
    g.restore();
  }
}

/* ───────────────────────── prints & labels ───────────────────────── */

type PrintStyle = 'chest' | 'big' | 'band' | 'badge' | 'script';

function setSpacing(g: CanvasRenderingContext2D, px: number) {
  (g as unknown as { letterSpacing?: string }).letterSpacing = `${px}px`;
}

function emblem(g: CanvasRenderingContext2D, kind: number, size: number, ink: string, accent: string) {
  g.save();
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineWidth = Math.max(1, size * 0.08);
  switch (kind % 4) {
    case 0: // mountains
      g.beginPath();
      g.moveTo(-size * 0.5, size * 0.3);
      g.lineTo(-size * 0.15, -size * 0.3);
      g.lineTo(0.05 * size, size * 0.02);
      g.lineTo(size * 0.2, -size * 0.15);
      g.lineTo(size * 0.5, size * 0.3);
      g.closePath();
      g.fill();
      g.fillStyle = accent;
      g.beginPath();
      g.arc(size * 0.28, -size * 0.32, size * 0.11, 0, Math.PI * 2);
      g.fill();
      break;
    case 1: // wave in a circle
      g.beginPath();
      g.arc(0, 0, size * 0.42, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(-size * 0.32, size * 0.05);
      g.bezierCurveTo(-size * 0.1, -size * 0.25, size * 0.05, size * 0.25, size * 0.32, -size * 0.05);
      g.strokeStyle = accent;
      g.stroke();
      break;
    case 2: // stacked diamond
      for (let i = 0; i < 2; i++) {
        g.fillStyle = i ? accent : ink;
        g.beginPath();
        const o = i * size * 0.16;
        g.moveTo(0, -size * 0.42 + o);
        g.lineTo(size * 0.3, o);
        g.lineTo(0, size * 0.42 + o * 0.2);
        g.lineTo(-size * 0.3, o);
        g.closePath();
        g.fill();
      }
      break;
    default: // star
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? size * 0.2 : size * 0.46;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
  }
  g.restore();
}

/** Paint a print centred at (cx, cy) (metres), `size` metres wide. */
function drawPrint(p: Painter, style: PrintStyle, cx: number, cy: number, size: number, label: string, ink: string, accent: string, seed: number, knock: boolean) {
  const px = Math.max(24, Math.round(size * p.s));
  const [cv, g] = makeCanvas(px, px);
  g.translate(px / 2, px / 2);
  const font = (wt: number, sz: number) => `${wt} ${Math.round(sz)}px Inter, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = label.toUpperCase();
  const fit = (t: string, maxW: number, start: number, wt = 900) => {
    let sz = start;
    g.font = font(wt, sz);
    while (g.measureText(t).width > maxW && sz > 6) {
      sz *= 0.92;
      g.font = font(wt, sz);
    }
    return sz;
  };
  if (style === 'chest') {
    emblem(g, seed, px * 0.34, ink, accent);
    g.fillStyle = ink;
    fit(text, px * 0.95, px * 0.17);
    g.fillText(text, 0, px * 0.33);
  } else if (style === 'script') {
    // a big italic wordmark with a swash underneath
    const fam = (sz: number) => `italic 700 ${Math.round(sz)}px Georgia, 'Times New Roman', serif`;
    let sz = px * 0.3;
    g.font = fam(sz);
    while (g.measureText(label).width > px * 0.92 && sz > 6) {
      sz *= 0.92;
      g.font = fam(sz);
    }
    g.fillStyle = ink;
    g.fillText(label, 0, -px * 0.02);
    g.strokeStyle = accent;
    g.lineWidth = Math.max(1, px * 0.018);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-px * 0.38, sz * 0.62);
    g.quadraticCurveTo(0, sz * 0.95, px * 0.42, sz * 0.5);
    g.stroke();
  } else if (style === 'big') {
    emblem(g, seed, px * 0.42, ink, accent);
    g.translate(0, -px * 0.1);
    g.fillStyle = ink;
    setSpacing(g, px * 0.01);
    fit(text, px * 0.96, px * 0.2);
    g.fillText(text, 0, px * 0.38);
    setSpacing(g, px * 0.03);
    g.font = font(600, px * 0.06);
    g.fillText(`EST. ${2000 + (seed % 24)}  ·  ORIGINAL GOODS`, 0, px * 0.52);
    g.fillStyle = accent;
    g.fillRect(-px * 0.4, px * 0.58, px * 0.8, px * 0.025);
  } else if (style === 'badge') {
    g.strokeStyle = ink;
    g.lineWidth = px * 0.035;
    g.beginPath();
    g.arc(0, 0, px * 0.44, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = px * 0.012;
    g.beginPath();
    g.arc(0, 0, px * 0.37, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = ink;
    // brand around the top of the ring
    g.font = font(800, px * 0.075);
    const chars = text.split('');
    const span = Math.min(Math.PI * 1.1, chars.length * 0.19);
    chars.forEach((ch, i) => {
      const a = -Math.PI / 2 - span / 2 + (span * (i + 0.5)) / chars.length;
      g.save();
      g.rotate(a + Math.PI / 2);
      g.fillText(ch, 0, -px * 0.405);
      g.restore();
    });
    emblem(g, seed, px * 0.36, ink, accent);
    g.font = font(700, px * 0.06);
    g.fillText('★ VINTAGE ★', 0, px * 0.27);
  } else {
    // vintage band / tour print, distressed
    g.fillStyle = accent;
    g.beginPath();
    g.arc(0, px * 0.02, px * 0.3, Math.PI, 0);
    g.fill();
    g.fillStyle = ink;
    for (let i = 0; i < 4; i++) g.fillRect(-px * 0.32, px * (-0.12 + i * 0.045), px * 0.64, px * 0.016);
    g.beginPath();
    g.moveTo(-px * 0.44, px * 0.06);
    g.lineTo(-px * 0.12, -px * 0.2);
    g.lineTo(px * 0.04, -px * 0.02);
    g.lineTo(px * 0.2, -px * 0.14);
    g.lineTo(px * 0.44, px * 0.06);
    g.closePath();
    g.fill();
    fit(text, px * 0.98, px * 0.22);
    g.fillText(text, 0, -px * 0.34);
    g.font = font(800, px * 0.07);
    setSpacing(g, px * 0.02);
    g.fillText(`WORLD TOUR '${String(80 + (seed % 20)).padStart(2, '0')}`, 0, px * 0.17);
    g.font = font(500, px * 0.045);
    g.fillText('LONDON · TOKYO · NEW YORK · BERLIN', 0, px * 0.25);
    // crackle: knock out speckles
    const r = new Rng(seed + 5);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < px * 6; i++) {
      g.fillStyle = `rgba(0,0,0,${r.float(0.3, 1)})`;
      g.fillRect(r.float(-px / 2, px / 2), r.float(-px / 2, px / 2), r.float(0.6, 2), r.float(0.6, 2));
    }
    g.globalCompositeOperation = 'source-over';
  }
  const G = p.g;
  G.save();
  G.translate(p.X(cx), p.Y(cy));
  if (knock) G.rotate(-0.06);
  G.globalAlpha = 0.94;
  G.drawImage(cv as CanvasImageSource, -px / 2, -px / 2, px, px);
  G.restore();
}

/** Quilting: darken toward a stitch line on both sides so each baffle reads as puffed. */
function baffleShade(p: Painter, a: P, b: P, up: P, spacing: number) {
  const { g } = p;
  const h = spacing * 0.5;
  for (const sgn of [1, -1]) {
    const x0 = p.X(a[0]);
    const y0 = p.Y(a[1]);
    const ox = up[0] * h * sgn * p.s;
    const oy = -up[1] * h * sgn * p.s;
    const grd = g.createLinearGradient(x0, y0, x0 + ox, y0 + oy);
    grd.addColorStop(0, 'rgba(0,0,0,0.30)');
    grd.addColorStop(0.35, 'rgba(0,0,0,0.08)');
    grd.addColorStop(0.75, 'rgba(255,255,255,0.06)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(p.X(b[0]), p.Y(b[1]));
    g.lineTo(p.X(b[0]) + ox, p.Y(b[1]) + oy);
    g.lineTo(x0 + ox, y0 + oy);
    g.closePath();
    g.fill();
  }
}

/** A woven brand label (inside the neck / on a waistband). */
function wovenLabel(p: Painter, cx: number, cy: number, w: number, h: number, label: string, size: string | undefined, bg = '#1d1d20', fg = '#f1ece2') {
  const { g, s } = p;
  g.save();
  g.translate(p.X(cx), p.Y(cy));
  g.fillStyle = bg;
  g.fillRect((-w / 2) * s, (-h / 2) * s, w * s, h * s);
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 1;
  g.strokeRect((-w / 2) * s, (-h / 2) * s, w * s, h * s);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${Math.max(5, Math.round(h * s * 0.42))}px Inter, Arial, sans-serif`;
  g.fillText(label.toUpperCase(), 0, size ? -h * s * 0.15 : 0, w * s * 0.9);
  if (size) {
    g.font = `600 ${Math.max(4, Math.round(h * s * 0.3))}px Inter, Arial, sans-serif`;
    g.fillText(size, 0, h * s * 0.3);
  }
  g.restore();
}

/** A metal zip down `pts` (top to bottom), with a slider and pull at the top. */
function zipper(p: Painter, pts: P[], tape: string, metal = '#c9ccd1') {
  stroke(p, pts, tape, 0.016);
  stroke(p, pts, 'rgba(0,0,0,0.25)', 0.0045);
  const { g, s } = p;
  // teeth
  g.save();
  g.setLineDash([0.0022 * s, 0.0016 * s]);
  g.lineWidth = Math.max(1, 0.006 * s);
  g.strokeStyle = metal;
  p.path(pts);
  g.stroke();
  g.restore();
  const [x, y] = pts[0];
  const slide: P = [x, y - 0.02];
  g.save();
  g.fillStyle = metal;
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1;
  g.fillRect(p.X(slide[0] - 0.008), p.Y(slide[1] + 0.012), 0.016 * s, 0.024 * s);
  g.strokeRect(p.X(slide[0] - 0.008), p.Y(slide[1] + 0.012), 0.016 * s, 0.024 * s);
  g.fillStyle = shade(metal, 0.15);
  g.fillRect(p.X(slide[0] - 0.005), p.Y(slide[1] - 0.012), 0.01 * s, 0.035 * s);
  g.restore();
}

function button(p: Painter, x: number, y: number, r: number, metal: string, letter?: string) {
  const { g, s } = p;
  const cx = p.X(x);
  const cy = p.Y(y);
  const grd = g.createRadialGradient(cx - r * s * 0.3, cy - r * s * 0.3, 0, cx, cy, r * s);
  grd.addColorStop(0, tint(metal, 0.5));
  grd.addColorStop(0.7, metal);
  grd.addColorStop(1, shade(metal, 0.35));
  g.fillStyle = grd;
  g.beginPath();
  g.arc(cx, cy, r * s, 0, Math.PI * 2);
  g.fill();
  if (letter) {
    g.fillStyle = shade(metal, 0.45);
    g.font = `800 ${Math.max(4, Math.round(r * s))}px Inter, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(letter, cx, cy + 0.5);
  }
}

/* ───────────────────────── the cloth mesh ───────────────────────── */

interface Hole {
  x: number;
  y: number;
  r: number;
}

interface ClothSpec {
  outline: P[];
  /** padded thickness (m) */
  T: number;
  /** distance over which the edge rolls up to full thickness (m) */
  R: number;
  /** wrinkle amplitude (m) */
  wrinkle: number;
  /** extra loft (m) at a point: quilting, pockets, the hood */
  loft?: (x: number, y: number) => number;
  holes: Hole[];
  /** texture cache key: everything paint() and the outline depend on */
  key: string;
  paint: (p: Painter, w: number, h: number) => void;
  material: { rough: number; sheen?: number; sheenColor?: string; clearcoat?: number };
  /** add a soft contact shadow under the outline (flat-lays) */
  contactShadow?: boolean;
}

function wrinkles(seed: number): (x: number, y: number) => number {
  const r = new Rng(seed * 7 + 3);
  const waves = Array.from({ length: 6 }, (_, i) => {
    const a = r.float(0, Math.PI);
    const lam = r.float(0.06, 0.17) * (1 + i * 0.12);
    return { kx: (Math.cos(a) * 2 * Math.PI) / lam, ky: (Math.sin(a) * 2 * Math.PI) / lam, ph: r.float(0, 6.283), amp: 1 / (1 + i * 0.45) };
  });
  const norm = waves.reduce((s, w) => s + w.amp, 0);
  return (x, y) => waves.reduce((s, w) => s + w.amp * Math.sin(w.kx * x + w.ky * y + w.ph), 0) / norm;
}

function clothMesh(c: BuildCtx, spec: ClothSpec): THREE.Mesh {
  const { k } = c;
  const b = bounds(spec.outline);
  const pad = 0.01;
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minY = b.minY - pad;
  const maxY = b.maxY + pad;
  const bw = maxX - minX;
  const bh = maxY - minY;
  const res = k.hq ? 1024 : 512;
  const s = res / Math.max(bw, bh);
  const cw = Math.max(8, Math.round(bw * s));
  const ch = Math.max(8, Math.round(bh * s));

  const map = cached(`cloth:${spec.key}:${res}`, () => {
    const [cv, g] = makeCanvas(cw, ch);
    spec.paint(painter(g, s, minX, maxY), cw, ch);
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
  const mask = cached(`clothmask:${spec.key}:${res}`, () => {
    const ms = s / 2;
    const [cv, g] = makeCanvas(Math.max(4, Math.round(bw * ms)), Math.max(4, Math.round(bh * ms)));
    const p = painter(g, ms, minX, maxY);
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#fff';
    p.path(spec.outline, true);
    g.fill();
    const r = new Rng(spec.holes.length * 31 + 7);
    g.fillStyle = '#000';
    for (const h of spec.holes) {
      g.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const rr = h.r * r.float(0.65, 1.15);
        const x = p.X(h.x + Math.cos(a) * rr);
        const y = p.Y(h.y + Math.sin(a) * rr);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
      g.fill();
    }
    return new THREE.CanvasTexture(cv as HTMLCanvasElement);
  });

  // lofted sheet
  const n = k.hq ? 128 : 72;
  const step = Math.max(bw, bh) / n;
  const nx = Math.max(2, Math.ceil(bw / step));
  const ny = Math.max(2, Math.ceil(bh / step));
  const count = (nx + 1) * (ny + 1);
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const sd = new Float32Array(count);
  const wr = wrinkles(c.rc.seed);
  const { T, R } = spec;
  for (let j = 0; j <= ny; j++) {
    const y = minY + (bh * j) / ny;
    for (let i = 0; i <= nx; i++) {
      const x = minX + (bw * i) / nx;
      const idx = j * (nx + 1) + i;
      const inn = inside(spec.outline, x, y);
      const d = edgeDist(spec.outline, x, y) * (inn ? 1 : -1);
      sd[idx] = d;
      let h = 0;
      if (d > 0) {
        const t = Math.min(1, d / R);
        h = T * (1 - Math.pow(1 - t, 2.2)) + t * (spec.wrinkle * wr(x, y) + (spec.loft ? spec.loft(x, y) : 0));
        h = Math.max(0.0004, h);
      }
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = h;
      pos[idx * 3 + 2] = -y;
      uv[idx * 2] = (x - minX) / bw;
      uv[idx * 2 + 1] = (y - minY) / bh;
    }
  }
  const index: number[] = [];
  const keep = -step * 1.5;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const bb = a + 1;
      const cc = a + nx + 1;
      const dd = cc + 1;
      if (Math.max(sd[a], sd[bb], sd[cc], sd[dd]) < keep) continue;
      index.push(a, bb, cc, bb, dd, cc);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    alphaMap: mask,
    alphaTest: 0.5,
    roughness: spec.material.rough,
    metalness: 0,
    side: THREE.DoubleSide,
    // a little velvet-like sheen on dark knits; it washes light colours out, so they get none
    sheen: spec.material.sheen ?? 0,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(spec.material.sheenColor ?? '#ffffff'),
    clearcoat: spec.material.clearcoat ?? 0,
    clearcoatRoughness: 0.45,
  });
  const mesh = k.add(geo, mat);
  if (spec.contactShadow) contactShadow(c, spec, minX, maxX, minY, maxY);
  return mesh;
}

/** A soft dark halo under a flat-lay so pale fabric still separates from a pale floor. */
function contactShadow(c: BuildCtx, spec: ClothSpec, minX: number, maxX: number, minY: number, maxY: number) {
  const m = 0.035;
  const x0 = minX - m;
  const x1 = maxX + m;
  const y0 = minY - m;
  const y1 = maxY + m;
  const res = c.k.hq ? 256 : 128;
  const s = res / Math.max(x1 - x0, y1 - y0);
  const tex = cached(`clothshadow:${spec.key}:${res}`, () => {
    const [cv, g] = makeCanvas(Math.max(4, Math.round((x1 - x0) * s)), Math.max(4, Math.round((y1 - y0) * s)));
    const p = painter(g, s, x0, y1);
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    // fake blur: concentric strokes fading outwards (no reliance on ctx.filter)
    const blur = 0.016 * s;
    const steps = 10;
    g.lineJoin = 'round';
    for (let i = steps; i >= 1; i--) {
      const a = Math.round(255 * (1 - i / (steps + 1)) * 0.5);
      g.strokeStyle = `rgb(${a},${a},${a})`;
      g.lineWidth = (blur * 2 * i) / steps;
      p.path(spec.outline, true);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    p.path(spec.outline, true);
    g.fill();
    return new THREE.CanvasTexture(cv as HTMLCanvasElement);
  });
  const mat = new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: tex, transparent: true, opacity: 0.32, depthWrite: false });
  const plane = c.k.add(new THREE.PlaneGeometry(x1 - x0, y1 - y0), mat, [(x0 + x1) / 2, 0.0006, -(y0 + y1) / 2], [-Math.PI / 2, 0, 0]);
  plane.castShadow = false;
  plane.receiveShadow = false;
  plane.renderOrder = -1;
}

/* ───────────────────────── garments ───────────────────────── */

interface TopFrame {
  cw: number;
  L: number;
  top: number;
  bottom: number;
  neckW: number;
  /** right shoulder point, armpit, cuff corners and the sleeve direction */
  S: P;
  A: P;
  cuffIn: P;
  cuffOut: P;
  dir: P;
  nrm: P;
  long: boolean;
}

function topFrame(cw: number, L: number, long: boolean, drop = 0): TopFrame {
  const top = L / 2;
  const bottom = -L / 2;
  const neckW = cw * 0.36;
  const S: P = [cw * (1 + drop), top - L * (0.075 + drop * 0.35)];
  const A: P = [cw * 0.985, top - L * (long ? 0.34 : 0.36) - drop * L * 0.3];
  const ang = long ? 1.1 : 0.58;
  const dir: P = [Math.cos(ang), -Math.sin(ang)];
  const nrm: P = [dir[1], -dir[0]];
  const sl = long ? L * 0.84 : L * 0.27;
  const cuffW = long ? cw * 0.38 : cw * 0.6;
  const cuffOut = add(S, dir, sl);
  const cuffIn = add(cuffOut, nrm, cuffW);
  return { cw, L, top, bottom, neckW, S, A, cuffIn, cuffOut, dir, nrm, long };
}

type Neck = 'crew' | 'hood' | 'collar';

function hoodCurve(f: TopFrame): P[] {
  const { neckW, top, L } = f;
  return curve(
    [
      [neckW * 1.22, top - 0.008],
      [neckW * 1.55, top + L * 0.12],
      [neckW * 1.38, top + L * 0.3],
      [neckW * 0.78, top + L * 0.405],
      [0, top + L * 0.425],
    ],
    28,
  );
}

function topOutline(f: TopFrame, neck: Neck): P[] {
  const { cw, top, bottom, neckW, S, A, cuffIn, cuffOut } = f;
  const right: P[] = [[0, bottom - 0.004], [cw * 0.985, bottom], [cw, bottom + 0.05], A, cuffIn, cuffOut, S];
  if (neck === 'hood') right.push(...hoodCurve(f));
  else if (neck === 'collar') right.push([neckW, top], [neckW * 1.02, top + 0.05], [neckW * 0.5, top + 0.056], [0, top + 0.056]);
  else right.push([neckW, top], [neckW * 0.55, top - 0.012], [0, top - 0.017]);
  return soften(mirror(right));
}

/** Body panel (no sleeves) for clipping body-only details. */
function bodyPoly(f: TopFrame): P[] {
  const { cw, top, bottom, neckW, S, A } = f;
  return mirror([[0, bottom - 0.01], [cw * 0.99, bottom - 0.01], A, S, [neckW, top + 0.06], [0, top + 0.06]]);
}

function sleevePoly(f: TopFrame, side: 1 | -1): P[] {
  const pts: P[] = [f.S, f.A, f.cuffIn, f.cuffOut];
  return side > 0 ? pts : flipX(pts);
}

function inSleeve(f: TopFrame, x: number, y: number): { u: number } | null {
  const ax = Math.abs(x);
  const [sx, sy] = f.S;
  const [qx, qy] = f.A;
  // right of the armhole line A→S means "in the sleeve"
  const cross = (sx - qx) * (y - qy) - (sy - qy) * (ax - qx);
  if (cross > 0) return null;
  return { u: (ax - sx) * f.dir[0] + (y - sy) * f.dir[1] };
}

function sizeOf(c: BuildCtx): string | undefined {
  for (const [k2, v] of c.item.variant) if (k2 === 'Size' || k2 === 'Waist') return k2 === 'Waist' ? `${v}W` : v;
  return undefined;
}

function holesFor(c: BuildCtx, candidates: P[]): Hole[] {
  const w = c.k.wear;
  if (w < 0.72) return [];
  const r = new Rng(c.rc.seed + 77);
  const n = w > 0.9 ? 2 : 1;
  const out: Hole[] = [];
  for (let i = 0; i < n && candidates.length; i++) {
    const [x, y] = candidates.splice(r.int(0, candidates.length - 1), 1)[0];
    out.push({ x, y, r: r.float(0.006, 0.013) });
  }
  return out;
}

export function garment(c: BuildCtx) {
  if (c.rc.shape === 'pants') return pants(c);
  return top(c);
}

function top(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const model = item.model;
  const shape = rc.shape as 'tshirt' | 'hoodie' | 'crewneck' | 'jacket';
  const label = k.knockoff ? misspell(rc.label, k.seed) : rc.label;
  const size = sizeOf(c);
  const wearB = Math.round(k.wear * 8);

  // ── what kind of top is this?
  const has = (re: RegExp) => re.test(model);
  const jacketKind =
    shape !== 'jacket' ? '' : has(/Puffer/) ? 'puffer' : has(/Parka/) ? 'parka' : has(/Denim/) ? 'denim' : has(/Leather|Moto/) ? 'moto' : has(/Fleece/) ? 'fleece' : has(/Bomber/) ? 'bomber' : 'shell';
  const long = shape !== 'tshirt' || has(/Long Sleeve/);
  const zip = has(/Zip|Tech Fleece/) || (shape === 'jacket' && jacketKind !== 'denim');
  const neck: Neck = shape === 'hoodie' ? 'hood' : shape === 'jacket' ? 'collar' : 'crew';
  const kind: FabricKind | 'leather' | 'nylon' =
    shape === 'tshirt'
      ? has(/Performance/)
        ? 'mesh'
        : 'knit'
      : shape === 'jacket'
        ? jacketKind === 'denim'
          ? 'denim'
          : jacketKind === 'moto'
            ? 'leather'
            : jacketKind === 'fleece'
              ? 'fleece'
              : 'nylon'
        : 'fleece';
  const quilted = jacketKind === 'puffer' || jacketKind === 'parka';
  // leather is dyed deep; the colour name is a hint, not a pastel
  const base = kind === 'leather' ? shade(rc.primary, 0.35) : rc.primary;
  const pal = palette(base);
  const print: PrintStyle | null =
    shape === 'jacket'
      ? jacketKind === 'denim' || jacketKind === 'moto'
        ? null
        : 'chest'
      : has(/Band/)
        ? 'band'
        : has(/Graphic/)
          ? 'big'
          : has(/Vintage Logo/)
            ? 'badge'
            : has(/Ringer/)
              ? 'script'
              : 'chest';
  const pocketTee = has(/Pocket Tee/);
  const ringer = has(/Ringer/);
  const sherpa = has(/Sherpa/);
  const oversized = has(/Oversized|Box/);
  const accent = Math.abs(luminance(rc.accent) - luminance(base)) > 0.25 ? rc.accent : pal.ink;
  const trimHex = ringer ? (isLight(base) ? (Math.abs(luminance(rc.accent) - luminance(base)) > 0.2 ? rc.accent : '#1d2b4a') : '#f3efe6') : pal.rib;

  if (c.pose === 'packed') return foldedTop(c, { base, pal, label, size, kind, neck, zip, quilted, print, accent, trimHex, sherpa, jacketKind, wearB });

  // ── proportions (dims are the folded size; a flat-lay is about twice as big)
  const cwMul = shape === 'tshirt' ? 1.0 : shape === 'jacket' ? 0.86 : 0.97;
  const lMul = shape === 'tshirt' ? 2.35 : shape === 'jacket' ? 1.8 : 2.0;
  const cw = W * cwMul * (oversized ? 1.1 : 1);
  const L = D * lMul * (jacketKind === 'parka' ? 1.28 : oversized ? 0.95 : 1);
  const f = topFrame(cw, L, long, oversized || shape === 'crewneck' ? 0.06 : 0);
  const outline = topOutline(f, neck);
  const { top: tY, bottom: bY, neckW, S, A, cuffIn, cuffOut, dir, nrm } = f;

  const ribH = shape === 'tshirt' ? 0.022 : 0.06;
  const waistband: P[] = [
    [-cw * 0.985, bY],
    [cw * 0.985, bY],
    [cw * 0.99, bY + ribH],
    [-cw * 0.99, bY + ribH],
  ];
  const cuffBand = (side: 1 | -1): P[] => {
    const pts: P[] = [cuffIn, cuffOut, add(cuffOut, dir, -(long ? 0.06 : 0.025)), add(cuffIn, dir, -(long ? 0.06 : 0.025))];
    return side > 0 ? pts : flipX(pts);
  };
  const frontNeck = (depth: number): P[] => {
    const half = curve(
      [
        [neckW, tY],
        [neckW * 0.86, tY - L * depth * 0.6],
        [neckW * 0.4, tY - L * depth * 0.96],
        [0, tY - L * depth],
      ],
      14,
    );
    return [...flipX(half.slice(1).reverse()), ...half];
  };
  const pocketY = bY + L * 0.13;
  const pocket: P[] = soften(
    [
      [-cw * 0.6, pocketY],
      [cw * 0.6, pocketY],
      [cw * 0.6, pocketY + L * 0.05],
      [cw * 0.4, pocketY + L * 0.24],
      [-cw * 0.4, pocketY + L * 0.24],
      [-cw * 0.6, pocketY + L * 0.05],
    ],
    0.015,
  );

  // ── loft
  const T = shape === 'tshirt' ? 0.009 : quilted ? 0.012 : shape === 'jacket' ? 0.012 : 0.015;
  const spacing = jacketKind === 'parka' ? 0.12 : 0.09;
  const baffle = (ph: number) => Math.pow(Math.abs(Math.sin(Math.PI * ph)), 0.7);
  const loft = (x: number, y: number): number => {
    let h = 0;
    if (neck === 'hood' && y > tY - 0.02) h += 0.009 * Math.min(1, (y - (tY - 0.02)) / 0.05);
    if (shape === 'hoodie' && !zip && inside(pocket, x, y)) h += 0.004;
    if (pocketTee && Math.abs(x - cw * 0.42) < 0.055 && Math.abs(y - (tY - L * 0.27)) < 0.065) h += 0.0015;
    if (quilted) {
      const sl = inSleeve(f, x, y);
      h += 0.03 * baffle(sl ? sl.u / spacing : (tY - y) / spacing);
    }
    return h;
  };

  const holes = holesFor(c, [[cw * 0.4, bY + L * 0.2], [-cw * 0.3, bY + L * 0.32], [cw * 0.1, tY - L * 0.35], lerp(S, cuffOut, 0.55)]);

  const key = ['top', shape, model, base, rc.accent, label, size, Math.round(W * 1000), Math.round(D * 1000), wearB, rc.seed % 16].join('|');
  const paint = (p: Painter, w: number, h: number) => {
    weave(p, w, h, base, kind, rc.seed);
    const g = p.g;
    // side and shoulder seams, sleeve seams
    for (const sd of [1, -1] as const) {
      const m = (pts: P[]) => (sd > 0 ? pts : flipX(pts));
      seam(pal, p, m([[cw * 0.985, bY + 0.004], A]));
      seam(pal, p, m([S, [neckW, tY]]));
      seam(pal, p, m([S, A]));
    }
    // jeans-style or ribbed hems
    if (shape === 'tshirt') {
      stitch(
        p,
        [
          [-cw * 0.98, bY + 0.018],
          [cw * 0.98, bY + 0.018],
        ],
        pal.stitch,
      );
      for (const sd of [1, -1] as const) stitch(p, sd > 0 ? [add(cuffIn, dir, -0.018), add(cuffOut, dir, -0.018)] : flipX([add(cuffIn, dir, -0.018), add(cuffOut, dir, -0.018)]), pal.stitch);
      if (ringer) {
        rib(pal, p, waistband, [0, 1], trimHex);
        for (const sd of [1, -1] as const) rib(pal, p, cuffBand(sd), dir[0] > 0 ? [nrm[0] * sd, nrm[1]] : nrm, trimHex);
      }
    } else if (shape !== 'jacket' || jacketKind === 'bomber' || jacketKind === 'fleece') {
      rib(pal, p, waistband, [0, 1], jacketKind === 'bomber' ? shade(base, 0.25) : pal.rib);
      for (const sd of [1, -1] as const) rib(pal, p, cuffBand(sd), [nrm[0] * sd, nrm[1]], jacketKind === 'bomber' ? shade(base, 0.25) : pal.rib);
    } else {
      stitch(
        p,
        [
          [-cw * 0.98, bY + 0.03],
          [cw * 0.98, bY + 0.03],
        ],
        pal.stitch,
      );
      for (const sd of [1, -1] as const) {
        const band = cuffBand(sd);
        seam(pal, p, [band[2], band[3]]);
      }
    }

    // quilting stitch lines (body horizontal, sleeves across the arm)
    if (quilted) {
      g.save();
      p.path(bodyPoly(f), true);
      g.clip();
      for (let y = tY - spacing; y > bY + 0.02; y -= spacing) baffleShade(p, [-cw * 1.2, y], [cw * 1.2, y], [0, 1], spacing);
      for (let y = tY - spacing; y > bY + 0.02; y -= spacing)
        stitch(
          p,
          [
            [-cw * 1.2, y],
            [cw * 1.2, y],
          ],
          pal.stitch,
        );
      g.restore();
      for (const sd of [1, -1] as const) {
        g.save();
        p.path(sleevePoly(f, sd), true);
        g.clip();
        for (let u = spacing; u < L; u += spacing) {
          const a = add(add(S, dir, u), nrm, -0.05);
          const b2 = add(add(S, dir, u), nrm, cw * 0.9);
          const seg: P[] = sd > 0 ? [a, b2] : flipX([a, b2]);
          baffleShade(p, seg[0], seg[1], sd > 0 ? [-dir[0], -dir[1]] : [dir[0], -dir[1]], spacing);
          stitch(p, seg, pal.stitch);
        }
        g.restore();
      }
    }

    // pocket (hoodies)
    if (shape === 'hoodie') {
      if (zip) {
        for (const sd of [1, -1] as const) {
          const pk: P[] =
            sd > 0
              ? pocket
                  .filter(([x]) => x > 0.01)
                  .concat([
                    [0.012, pocketY + L * 0.24],
                    [0.012, pocketY],
                  ])
              : flipX(
                  pocket
                    .filter(([x]) => x > 0.01)
                    .concat([
                      [0.012, pocketY + L * 0.24],
                      [0.012, pocketY],
                    ]),
                );
          stroke(p, pk, pal.seam, 0.002, true);
          stitch(p, pk, pal.stitch, true);
        }
      } else {
        g.save();
        p.path(pocket, true);
        g.fillStyle = 'rgba(0,0,0,0.03)';
        g.fill();
        g.restore();
        stroke(p, pocket, pal.seam, 0.0025, true);
        stitch(
          p,
          pocket.map(([x, y]) => [x * 0.97, y + (y < pocketY + 0.02 ? 0.006 : 0)] as P),
          pal.stitch,
          true,
        );
        // dark slits at the pocket openings
        for (const sd of [1, -1] as const) {
          const slit: P[] = [
            [cw * 0.6 * sd, pocketY + L * 0.05],
            [cw * 0.4 * sd, pocketY + L * 0.24],
          ];
          stroke(p, slit, shade(base, 0.45), 0.004);
        }
      }
    }
    if (pocketTee) {
      const px0 = cw * 0.42;
      const py0 = tY - L * 0.27;
      const pk: P[] = [
        [px0 - 0.055, py0 + 0.06],
        [px0 + 0.055, py0 + 0.06],
        [px0 + 0.055, py0 - 0.05],
        [px0, py0 - 0.065],
        [px0 - 0.055, py0 - 0.05],
      ];
      stroke(p, pk, pal.seam, 0.002, true);
      stitch(
        p,
        pk.map(([x, y]) => [px0 + (x - px0) * 0.9, py0 + (y - py0) * 0.9] as P),
        pal.stitch,
        true,
      );
      stroke(p, [pk[0], pk[1]], shade(base, 0.3), 0.003);
    }

    // jacket fronts
    if (shape === 'jacket') {
      if (jacketKind === 'denim') {
        // yoke, placket, chest pockets with flaps, copper buttons, waistband
        const yokeY = tY - L * 0.2;
        seam(
          pal,
          p,
          [
            [-cw, yokeY],
            [cw, yokeY],
          ],
          false,
          0.006,
          '#d6a24a',
        );
        stroke(
          p,
          [
            [0, tY - 0.01],
            [0, bY],
          ],
          'rgba(0,0,0,0.35)',
          0.003,
        );
        for (const sd of [1, -1]) {
          stitch(
            p,
            [
              [0.018 * sd, tY - 0.02],
              [0.018 * sd, bY + 0.05],
            ],
            '#d6a24a',
          );
          const px0 = cw * 0.45 * sd;
          const flap: P[] = [
            [px0 - 0.07, yokeY - 0.01],
            [px0 + 0.07, yokeY - 0.01],
            [px0 + 0.07, yokeY - 0.045],
            [px0, yokeY - 0.065],
            [px0 - 0.07, yokeY - 0.045],
          ];
          stroke(p, flap, pal.seam, 0.0025, true);
          stitch(
            p,
            flap.map(([x, y]) => [px0 + (x - px0) * 0.9, yokeY - 0.035 + (y - yokeY + 0.035) * 0.8] as P),
            '#d6a24a',
            true,
          );
          button(p, px0, yokeY - 0.05, 0.008, '#b87333', label[0]);
          const pocketBox: P[] = [
            [px0 - 0.07, yokeY - 0.06],
            [px0 + 0.07, yokeY - 0.06],
            [px0 + 0.07, yokeY - 0.17],
            [px0 - 0.07, yokeY - 0.17],
          ];
          stitch(p, pocketBox, '#d6a24a', true);
          // vertical front pleats
          stitch(
            p,
            [
              [px0 - 0.04, yokeY - 0.18],
              [px0 - 0.04, bY + 0.06],
            ],
            '#d6a24a',
          );
        }
        for (let i = 0; i < 5; i++) button(p, 0, tY - 0.03 - i * ((L - 0.1) / 5), 0.0085, '#b87333', label[0]);
        seam(
          pal,
          p,
          [
            [-cw * 0.98, bY + 0.05],
            [cw * 0.98, bY + 0.05],
          ],
          false,
          -0.006,
          '#d6a24a',
        );
      } else if (jacketKind === 'moto') {
        // asymmetric zip, wide lapels with snaps, belt
        const zipPts: P[] = [
          [-cw * 0.55, tY - 0.02],
          [-0.02, tY - L * 0.32],
          [cw * 0.22, bY + 0.02],
        ];
        const lapelR: P[] = [
          [neckW, tY],
          [cw * 0.62, tY - L * 0.2],
          [cw * 0.28, tY - L * 0.36],
          [0.05, tY - L * 0.3],
        ];
        const lapelL: P[] = [
          [-neckW, tY],
          [-cw * 0.7, tY - L * 0.12],
          [-cw * 0.5, tY - L * 0.28],
          [-cw * 0.4, tY - 0.03],
        ];
        for (const lp of [lapelR, lapelL]) {
          g.save();
          p.path(lp, true);
          g.fillStyle = 'rgba(255,255,255,0.05)';
          g.fill();
          g.restore();
          stroke(p, lp, 'rgba(0,0,0,0.6)', 0.003, true);
          stitch(p, lp, 'rgba(255,255,255,0.18)', true);
        }
        zipper(p, zipPts, shade(base, 0.2));
        for (const pt of [lapelR[2], lapelL[2]] as P[]) button(p, pt[0] * 0.92, pt[1] + 0.01, 0.0065, '#c9ccd1');
        const beltY = bY + 0.05;
        stroke(
          p,
          [
            [-cw * 0.98, beltY],
            [cw * 0.98, beltY],
          ],
          shade(base, 0.25),
          0.03,
        );
        stroke(
          p,
          [
            [-cw * 0.98, beltY + 0.015],
            [cw * 0.98, beltY + 0.015],
          ],
          'rgba(255,255,255,0.12)',
          0.0015,
        );
        g.save();
        g.strokeStyle = '#c9ccd1';
        g.lineWidth = Math.max(1, 0.004 * p.s);
        g.strokeRect(p.X(cw * 0.55), p.Y(beltY + 0.02), 0.04 * p.s, 0.04 * p.s);
        g.restore();
        for (const sd of [1, -1])
          zipper(
            p,
            [
              [sd * cw * 0.35, tY - L * 0.55],
              [sd * cw * 0.62, tY - L * 0.66],
            ],
            shade(base, 0.2),
          );
      } else {
        // collar stand
        const collar: P[] = [
          [-neckW, tY],
          [neckW, tY],
          [neckW * 1.02, tY + 0.05],
          [-neckW * 1.02, tY + 0.05],
        ];
        g.save();
        p.path(collar, true);
        g.fillStyle = jacketKind === 'bomber' ? shade(base, 0.25) : 'rgba(0,0,0,0.08)';
        g.fill();
        g.restore();
        seam(pal, p, [
          [-neckW, tY],
          [neckW, tY],
        ]);
        if (jacketKind === 'bomber') rib(pal, p, collar, [0, 1], shade(base, 0.25));
        // storm flap shadow + zip
        stroke(
          p,
          [
            [0.016, tY + 0.05],
            [0.016, bY],
          ],
          'rgba(0,0,0,0.12)',
          0.006,
        );
        zipper(
          p,
          [
            [0, tY + 0.048],
            [0, bY + 0.004],
          ],
          shade(base, 0.25),
        );
        // welt pockets with zips
        for (const sd of [1, -1]) {
          const a: P = [sd * cw * 0.32, bY + L * 0.32];
          const b2: P = [sd * cw * 0.72, bY + L * 0.2];
          stroke(p, [a, b2], 'rgba(0,0,0,0.35)', 0.008);
          stroke(p, [a, b2], shade(base, 0.25), 0.004);
        }
        if (jacketKind === 'fleece')
          zipper(
            p,
            [
              [cw * 0.25, tY - L * 0.16],
              [cw * 0.62, tY - L * 0.2],
            ],
            shade(base, 0.2),
          );
        if (jacketKind === 'bomber') zipper(p, flipX([add(lerp(S, cuffOut, 0.2), nrm, cw * 0.1), add(lerp(S, cuffOut, 0.34), nrm, cw * 0.1)]), shade(base, 0.2));
        if (jacketKind === 'shell') {
          // taped seams look
          for (const sd of [1, -1] as const) stroke(p, sd > 0 ? [S, [neckW, tY]] : flipX([S, [neckW, tY]]), 'rgba(255,255,255,0.12)', 0.006);
        }
      }
    }

    // necklines
    if (neck === 'crew') {
      const fn = frontNeck(shape === 'crewneck' ? 0.09 : 0.1);
      // inside of the back, seen through the neck opening
      const backNeck: P[] = curve(
        [
          [neckW, tY],
          [neckW * 0.55, tY - 0.012],
          [0, tY - 0.017],
        ],
        10,
      );
      const backFull: P[] = [...flipX(backNeck), ...backNeck.slice(0, -1).reverse()];
      g.save();
      p.path([...fn, ...backNeck.slice(1), ...flipX(backNeck).reverse().slice(1)], true);
      g.fillStyle = pal.inner;
      g.fill();
      g.restore();
      // the back collar seen from inside, then the brand label below it
      const bandW = shape === 'crewneck' ? 0.028 : 0.02;
      rib(
        pal,
        p,
        [
          ...backFull,
          ...backFull
            .slice()
            .reverse()
            .map(([x, y]) => [x * 0.96, y - bandW * 0.7] as P),
        ],
        [0, 1],
        shade(trimHex, 0.12),
      );
      wovenLabel(p, 0, tY - 0.017 - bandW * 0.7 - 0.014, 0.05, 0.022, label, size, isLight(base) ? '#1d1d20' : '#efe9dc', isLight(base) ? '#efe9dc' : '#1d1d20');
      // ribbed collar band along the front neckline
      const innerB = fn.map(([x, y]) => [x * (1 - bandW / neckW), Math.min(tY, y + bandW * 0.9)] as P);
      rib(pal, p, [...fn, ...innerB.slice().reverse()], [0, 1], trimHex);
      stitch(
        p,
        fn.map(([x, y]) => [x, y - 0.006] as P),
        pal.stitch,
      );
      if (shape === 'crewneck') {
        // V insert under the collar
        const v: P[] = [
          [-0.022, tY - L * 0.09 - 0.004],
          [0.022, tY - L * 0.09 - 0.004],
          [0, tY - L * 0.09 - 0.05],
        ];
        rib(pal, p, v, [0, 1], pal.rib);
      }
    } else if (neck === 'hood') {
      const rim: P[] = curve(
        [
          [neckW * 1.05, tY - 0.004],
          [neckW * 0.86, tY - L * 0.07],
          [neckW * 0.32, tY - L * 0.125],
          [-0.03, tY - L * 0.14],
        ],
        16,
      );
      const rimL = flipX(rim);
      const upper: P[] = curve(
        [
          [neckW * 1.0, tY],
          [neckW * 0.6, tY + L * 0.05],
          [0, tY + L * 0.065],
        ],
        12,
      );
      // hood interior seen through the opening
      g.save();
      p.path([...rim, ...rimL.slice().reverse(), ...flipX(upper), ...upper.slice().reverse()], true);
      g.fillStyle = sherpa ? '#efe7d6' : pal.inner;
      g.fill();
      if (sherpa) {
        g.clip();
        const r = new Rng(rc.seed + 3);
        for (let i = 0; i < 900; i++) {
          g.fillStyle = r.chance(0.5) ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.5)';
          g.beginPath();
          g.arc(p.X(r.float(-neckW * 1.1, neckW * 1.1)), p.Y(tY + r.float(-L * 0.14, L * 0.07)), r.float(1, 2.5), 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
      // hood centre seam and the shadow where the hood lies on the shoulders
      seam(
        pal,
        p,
        [
          [0, tY + L * 0.43],
          [0, tY + L * 0.07],
        ],
        false,
      );
      stitch(
        p,
        [
          [0.006, tY + L * 0.42],
          [0.006, tY + L * 0.08],
        ],
        pal.stitch,
      );
      stroke(
        p,
        [
          [neckW * 1.05, tY - 0.004],
          [S[0] * 0.98, S[1]],
        ],
        'rgba(0,0,0,0.10)',
        0.01,
      );
      stroke(
        p,
        flipX([
          [neckW * 1.05, tY - 0.004],
          [S[0] * 0.98, S[1]],
        ]),
        'rgba(0,0,0,0.10)',
        0.01,
      );
      // the hood rim (doubled hem) on both sides, crossing at the front
      for (const rm of [rimL, rim]) {
        stroke(p, rm, 'rgba(0,0,0,0.22)', 0.03);
        stroke(p, rm, isLight(base) ? shade(base, 0.03) : tint(base, 0.06), 0.026);
        stitch(
          p,
          rm.map(([x, y]) => [x * 0.985, y + 0.008] as P),
          pal.stitch,
        );
      }
      if (!zip) {
        // drawstrings with metal eyelets and aglets
        const cord = isLight(base) ? '#fbfaf6' : mixHex(base, '#ffffff', 0.75);
        for (const sd of [1, -1]) {
          const ey: P = [0.04 * sd, tY - L * 0.112];
          const end: P = [0.055 * sd + 0.008, tY - L * 0.38];
          const cordPts = curve([ey, [0.05 * sd, tY - L * 0.2], [0.048 * sd + 0.004, tY - L * 0.3], end], 14);
          stroke(p, cordPts, 'rgba(0,0,0,0.2)', 0.009);
          stroke(p, cordPts, cord, 0.0065);
          const ag = add(end, [0.0015, -0.012]);
          stroke(p, [end, ag], '#c9ccd1', 0.0075);
          g.save();
          g.strokeStyle = '#b8bcc3';
          g.lineWidth = Math.max(1, 0.0025 * p.s);
          g.beginPath();
          g.arc(p.X(ey[0]), p.Y(ey[1]), 0.0055 * p.s, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
      }
    }

    if (zip && shape === 'hoodie')
      zipper(
        p,
        [
          [0, tY - L * 0.13],
          [0, bY + 0.004],
        ],
        shade(base, 0.2),
      );

    // print
    if (print) {
      if (print === 'chest') drawPrint(p, 'chest', cw * 0.42, tY - L * (shape === 'jacket' ? 0.2 : 0.22), cw * 0.32, label, pal.ink, accent, rc.seed, k.knockoff);
      else if (print === 'script') drawPrint(p, 'script', 0, tY - L * 0.3, cw * 0.8, label, trimHex === pal.rib ? pal.ink : trimHex, accent, rc.seed, k.knockoff);
      else drawPrint(p, print, 0, tY - L * (shape === 'hoodie' ? 0.36 : 0.33), cw * (print === 'band' ? 1.1 : 0.95), label, pal.ink, accent, rc.seed, k.knockoff);
    }
    wearPaint(p, w, h, base, k.wear, rc.seed, holes, kind === 'leather');
  };

  clothMesh(c, {
    outline,
    T,
    R: quilted ? 0.045 : shape === 'tshirt' ? 0.02 : 0.032,
    wrinkle: shape === 'tshirt' ? 0.0022 : quilted ? 0.002 : 0.003,
    loft,
    holes,
    key,
    paint,
    contactShadow: true,
    material: {
      rough: kind === 'leather' ? 0.42 : kind === 'nylon' ? 0.5 : 0.93,
      sheen: kind === 'leather' || kind === 'nylon' || isLight(base) ? 0 : 0.35,
      sheenColor: tint(base, 0.35),
      clearcoat: kind === 'leather' ? 0.3 : kind === 'nylon' ? 0.15 : 0,
    },
  });
  void H;
}

interface FoldOpts {
  base: string;
  pal: Pal;
  label: string;
  size: string | undefined;
  kind: FabricKind | 'leather' | 'nylon';
  neck: Neck;
  zip: boolean;
  quilted: boolean;
  print: PrintStyle | null;
  accent: string;
  trimHex: string;
  sherpa: boolean;
  jacketKind: string;
  wearB: number;
}

/** A top folded for its box: a soft rectangle with the collar, a fold line and a peek of the print. */
function foldedTop(c: BuildCtx, o: FoldOpts) {
  const { k, rc, W, H, D } = c;
  const w = W * 0.97;
  const d = D * 0.97;
  const tY = d / 2;
  const bY = -d / 2;
  const outline = soften(
    [
      [-w / 2, bY],
      [w / 2, bY],
      [w / 2, tY],
      [-w / 2, tY],
    ],
    0.02,
  );
  const neckW = w * 0.2;
  const key = ['fold', c.rc.shape, c.item.model, o.base, rc.accent, o.label, o.size, Math.round(W * 1000), Math.round(D * 1000), o.wearB, rc.seed % 16].join('|');
  const pal = o.pal;
  const spacing = d / 4;
  clothMesh(c, {
    outline,
    T: Math.max(0.01, H * 0.8),
    R: Math.min(w, d) * 0.16,
    wrinkle: 0.0015,
    loft: (x, y) => (o.quilted ? 0.012 * Math.pow(Math.abs(Math.sin((Math.PI * (tY - y)) / spacing)), 0.7) : 0) + (Math.abs(x) < neckW * 1.2 && y > tY - d * 0.2 ? 0.004 : 0),
    holes: [],
    key,
    material: {
      rough: o.kind === 'leather' ? 0.42 : o.kind === 'nylon' ? 0.5 : 0.93,
      clearcoat: o.kind === 'leather' ? 0.3 : 0,
      sheen: isLight(o.base) || o.kind === 'leather' || o.kind === 'nylon' ? 0 : 0.35,
      sheenColor: tint(o.base, 0.35),
    },
    paint: (p, cw2, ch2) => {
      weave(p, cw2, ch2, o.base, o.kind, rc.seed);
      const g = p.g;
      // folded-in sleeves/sides: soft creases near the edges, one fold across the middle
      for (const sd of [1, -1])
        stroke(
          p,
          [
            [sd * w * 0.36, tY - 0.01],
            [sd * w * 0.36, bY + 0.01],
          ],
          'rgba(0,0,0,0.10)',
          0.006,
        );
      stroke(
        p,
        [
          [-w / 2, bY + d * 0.33],
          [w / 2, bY + d * 0.33],
        ],
        'rgba(0,0,0,0.12)',
        0.008,
      );
      stroke(
        p,
        [
          [-w / 2, bY + d * 0.33 + 0.004],
          [w / 2, bY + d * 0.33 + 0.004],
        ],
        'rgba(255,255,255,0.15)',
        0.003,
      );
      if (o.quilted)
        for (let y = tY - spacing; y > bY; y -= spacing)
          stitch(
            p,
            [
              [-w / 2, y],
              [w / 2, y],
            ],
            pal.stitch,
          );
      const fn = curve(
        [
          [neckW, tY],
          [neckW * 0.8, tY - d * 0.1],
          [0, tY - d * 0.15],
        ],
        12,
      );
      const front = [...flipX(fn.slice(1).reverse()), ...fn];
      if (o.neck === 'collar') {
        const collar: P[] = [
          [-neckW, tY],
          [neckW, tY],
          [neckW, tY - 0.04],
          [-neckW, tY - 0.04],
        ];
        rib(pal, p, collar, [0, 1], o.jacketKind === 'bomber' ? shade(o.base, 0.25) : pal.rib);
      } else {
        g.save();
        p.path([...front, [neckW, tY], [-neckW, tY]], true);
        g.fillStyle = o.neck === 'hood' && o.sherpa ? '#efe7d6' : pal.inner;
        g.fill();
        g.restore();
        wovenLabel(p, 0, tY - 0.025, 0.045, 0.02, o.label, o.size, isLight(o.base) ? '#1d1d20' : '#efe9dc', isLight(o.base) ? '#efe9dc' : '#1d1d20');
        stroke(p, front, 'rgba(0,0,0,0.25)', o.neck === 'hood' ? 0.026 : 0.02);
        stroke(p, front, o.neck === 'hood' ? (isLight(o.base) ? shade(o.base, 0.03) : tint(o.base, 0.06)) : o.trimHex, o.neck === 'hood' ? 0.022 : 0.016);
      }
      if (o.zip)
        zipper(
          p,
          [
            [0, o.neck === 'collar' ? tY - 0.002 : tY - d * 0.15],
            [0, bY + 0.004],
          ],
          shade(o.base, 0.2),
        );
      if (o.print === 'big' || o.print === 'band' || o.print === 'badge') drawPrint(p, o.print, 0, tY - d * 0.55, w * 0.62, o.label, pal.ink, o.accent, rc.seed, k.knockoff);
      else if (o.print)
        drawPrint(
          p,
          o.print === 'script' ? 'script' : 'chest',
          o.print === 'script' ? 0 : w * 0.2,
          tY - d * 0.32,
          w * (o.print === 'script' ? 0.5 : 0.22),
          o.label,
          pal.ink,
          o.accent,
          rc.seed,
          k.knockoff,
        );
      wearPaint(p, cw2, ch2, o.base, k.wear, rc.seed, [], o.kind === 'leather');
    },
  });
}

function pants(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const model = item.model;
  const base = rc.primary;
  const pal = palette(base);
  const label = k.knockoff ? misspell(rc.label, k.seed) : rc.label;
  const size = sizeOf(c);
  const wearB = Math.round(k.wear * 8);
  const style = /Cargo/.test(model) ? 'cargo' : /Chino/.test(model) ? 'chino' : /Jogger/.test(model) ? 'jogger' : 'jeans';
  const fit = /Slim/.test(model) ? 0.78 : /Relaxed/.test(model) ? 1.0 : /Straight/.test(model) ? 0.88 : style === 'jogger' ? 0.64 : 0.86;
  const kind: FabricKind = style === 'jeans' ? 'denim' : style === 'jogger' ? 'fleece' : 'canvas';
  const thread = style === 'jeans' ? '#d6a24a' : pal.stitch;
  const metal = style === 'jeans' ? '#b08d57' : '#9fa3aa';

  if (c.pose === 'packed') {
    const w = W * 0.97;
    const d = D * 0.97;
    const tY = d / 2;
    const bY = -d / 2;
    const outline = soften(
      [
        [-w / 2, bY],
        [w / 2, bY],
        [w / 2, tY],
        [-w / 2, tY],
      ],
      0.02,
    );
    clothMesh(c, {
      outline,
      T: Math.max(0.01, H * 0.8),
      R: Math.min(w, d) * 0.16,
      wrinkle: 0.0015,
      holes: [],
      key: ['pfold', model, base, label, size, Math.round(W * 1000), Math.round(D * 1000), wearB, rc.seed % 16].join('|'),
      material: { rough: 0.93, sheen: isLight(base) ? 0 : 0.3, sheenColor: tint(base, 0.35) },
      paint: (p, cw2, ch2) => {
        weave(p, cw2, ch2, base, kind, rc.seed);
        const wb: P[] = [
          [-w / 2, tY],
          [w / 2, tY],
          [w / 2, tY - 0.04],
          [-w / 2, tY - 0.04],
        ];
        if (style === 'jogger') rib(pal, p, wb, [0, 1]);
        else {
          seam(
            pal,
            p,
            [
              [-w / 2, tY - 0.04],
              [w / 2, tY - 0.04],
            ],
            false,
            0.006,
            thread,
          );
          stitch(
            p,
            [
              [-w / 2, tY - 0.006],
              [w / 2, tY - 0.006],
            ],
            thread,
          );
          for (const x of [-w * 0.42, -w * 0.14, w * 0.3]) {
            stroke(
              p,
              [
                [x, tY + 0.002],
                [x, tY - 0.05],
              ],
              'rgba(0,0,0,0.2)',
              0.016,
            );
            stroke(
              p,
              [
                [x, tY + 0.002],
                [x, tY - 0.05],
              ],
              shade(base, 0.05),
              0.013,
            );
          }
          button(p, w * 0.08, tY - 0.02, 0.009, metal, label[0]);
          stitch(
            p,
            curve(
              [
                [w * 0.08 - 0.03, tY - 0.045],
                [w * 0.08 - 0.03, bY + d * 0.35],
                [w * 0.08, bY + d * 0.25],
              ],
              10,
            ),
            thread,
          );
        }
        stroke(
          p,
          [
            [-w / 2, bY + d * 0.5],
            [w / 2, bY + d * 0.5],
          ],
          'rgba(0,0,0,0.12)',
          0.008,
        );
        wearPaint(p, cw2, ch2, base, k.wear, rc.seed, []);
      },
    });
    return;
  }

  const ww = W * 0.72;
  const L = D * 2.55;
  const tY = L / 2;
  const bY = -L / 2;
  const crotchY = tY - L * 0.33;
  const legW = ww * fit;
  const innerHem = ww * 0.12;
  const outerHem = innerHem + legW;
  const hip: P = [ww * 1.07, tY - L * 0.17];
  const right: P[] = [[0, crotchY], [ww * 0.06, crotchY - 0.02], [innerHem, bY], [outerHem, bY], hip, [ww, tY], [0, tY]];
  const outline = soften(mirror(right), 0.02);

  const holes = holesFor(c, [
    [(innerHem + outerHem) / 2, bY + L * 0.42],
    [-(innerHem + outerHem) / 2 - 0.01, bY + L * 0.45],
    [ww * 0.5, tY - L * 0.28],
  ]);
  const legCenter = (innerHem + outerHem) / 2;
  const key = ['pants', model, base, label, size, Math.round(W * 1000), Math.round(D * 1000), wearB, rc.seed % 16].join('|');
  const pocketBox = (sd: number): P[] => {
    const x0 = sd * (legCenter + ww * 0.12);
    const y0 = tY - L * 0.52;
    return [
      [x0 - 0.075, y0 + 0.09],
      [x0 + 0.075, y0 + 0.09],
      [x0 + 0.075, y0 - 0.09],
      [x0 - 0.075, y0 - 0.09],
    ];
  };

  clothMesh(c, {
    outline,
    T: style === 'jogger' ? 0.012 : 0.008,
    R: 0.03,
    wrinkle: 0.0028,
    loft: (x, y) => {
      let h = 0;
      if (y > tY - 0.045) h += 0.003;
      if (style === 'cargo') for (const sd of [1, -1]) if (inside(pocketBox(sd), x, y)) h += 0.004;
      // knee/hem bunching
      if (y < bY + 0.12) h += 0.002 * Math.sin((y - bY) * 70) ** 2;
      return h;
    },
    holes,
    key,
    contactShadow: true,
    material: { rough: 0.93, sheen: isLight(base) ? 0 : 0.3, sheenColor: tint(base, 0.35) },
    paint: (p, w, h) => {
      weave(p, w, h, base, kind, rc.seed);
      const g = p.g;
      if (style === 'jeans') {
        // fades down the thighs and at the knees (soft vertical ellipses), whiskers at the hips
        for (const sd of [1, -1]) {
          for (const [yy, rx, ry, a] of [
            [tY - L * 0.36, 0.06, 0.16, 0.11],
            [bY + L * 0.4, 0.05, 0.08, 0.08],
          ] as const) {
            g.save();
            g.translate(p.X(sd * legCenter), p.Y(yy));
            g.scale(rx / ry, 1);
            const R = ry * p.s;
            const grd = g.createRadialGradient(0, 0, 0, 0, 0, R);
            grd.addColorStop(0, `rgba(255,255,255,${a})`);
            grd.addColorStop(0.6, `rgba(255,255,255,${a * 0.45})`);
            grd.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = grd;
            g.fillRect(-R, -R, R * 2, R * 2);
            g.restore();
          }
          for (let i = 0; i < 5; i++) {
            const y0 = crotchY + 0.03 - i * 0.022;
            stroke(
              p,
              curve(
                [
                  [sd * 0.04, y0],
                  [sd * (0.09 + i * 0.01), y0 - 0.006],
                  [sd * (0.15 + i * 0.012), y0 + 0.004],
                ],
                8,
              ),
              'rgba(255,255,255,0.10)',
              0.004,
            );
          }
        }
      }
      // waistband, belt loops, button, fly
      const wb: P[] = [
        [-ww, tY],
        [ww, tY],
        [ww * 1.004, tY - 0.042],
        [-ww * 1.004, tY - 0.042],
      ];
      if (style === 'jogger') {
        rib(
          pal,
          p,
          wb.map(([x, y]) => [x, y < tY ? tY - 0.055 : y] as P),
          [0, 1],
        );
        for (const sd of [1, -1]) {
          const cordPts = curve(
            [
              [0.012 * sd, tY - 0.03],
              [0.025 * sd, tY - 0.1],
              [0.02 * sd + 0.006, tY - 0.17],
            ],
            10,
          );
          stroke(p, cordPts, 'rgba(0,0,0,0.2)', 0.008);
          stroke(p, cordPts, isLight(base) ? '#fbfaf6' : tint(base, 0.7), 0.0055);
        }
        for (const sd of [1, -1] as const) {
          const cuff: P[] =
            sd > 0
              ? [
                  [innerHem, bY],
                  [outerHem, bY],
                  [outerHem + 0.002, bY + 0.07],
                  [innerHem - 0.002, bY + 0.07],
                ]
              : flipX([
                  [innerHem, bY],
                  [outerHem, bY],
                  [outerHem + 0.002, bY + 0.07],
                  [innerHem - 0.002, bY + 0.07],
                ]);
          rib(pal, p, cuff, [0, 1]);
        }
      } else {
        seam(
          pal,
          p,
          [
            [-ww, tY - 0.042],
            [ww, tY - 0.042],
          ],
          false,
          0.006,
          thread,
        );
        stitch(
          p,
          [
            [-ww, tY - 0.007],
            [ww, tY - 0.007],
          ],
          thread,
        );
        for (const x of [-ww * 0.88, -ww * 0.42, ww * 0.42, ww * 0.88]) {
          stroke(
            p,
            [
              [x, tY + 0.002],
              [x, tY - 0.052],
            ],
            'rgba(0,0,0,0.22)',
            0.017,
          );
          stroke(
            p,
            [
              [x, tY + 0.002],
              [x, tY - 0.052],
            ],
            shade(base, 0.04),
            0.0135,
          );
          stitch(
            p,
            [
              [x - 0.004, tY - 0.003],
              [x + 0.004, tY - 0.003],
            ],
            thread,
          );
          stitch(
            p,
            [
              [x - 0.004, tY - 0.048],
              [x + 0.004, tY - 0.048],
            ],
            thread,
          );
        }
        button(p, 0.0, tY - 0.021, 0.0095, metal, label[0]);
        stroke(
          p,
          [
            [0.0, tY - 0.044],
            [0.0, crotchY + 0.02],
          ],
          'rgba(0,0,0,0.3)',
          0.0025,
        );
        stitch(
          p,
          curve(
            [
              [-0.035, tY - 0.046],
              [-0.036, crotchY + 0.08],
              [-0.022, crotchY + 0.035],
              [0, crotchY + 0.02],
            ],
            12,
          ),
          thread,
        );
      }
      // front pockets
      for (const sd of [1, -1]) {
        const open: P[] =
          style === 'chino' || style === 'jogger'
            ? [
                [sd * ww * 0.62, tY - 0.045],
                [sd * ww * 1.04, tY - L * 0.14],
              ]
            : curve(
                [
                  [sd * ww * 0.55, tY - 0.045],
                  [sd * ww * 0.68, tY - L * 0.11],
                  [sd * ww * 1.03, tY - L * 0.15],
                ],
                12,
              );
        stroke(p, open, shade(base, 0.45), 0.0035);
        stitch(
          p,
          open.map(([x, y]) => [x + sd * 0.005, y - 0.004] as P),
          thread,
        );
        if (style === 'jeans') {
          for (const pt of [open[0], open[open.length - 1]]) button(p, pt[0], pt[1] - 0.004, 0.0035, metal);
        }
      }
      if (style === 'jeans') {
        const cp: P[] = [
          [ww * 0.62, tY - 0.06],
          [ww * 0.86, tY - 0.06],
          [ww * 0.88, tY - 0.12],
          [ww * 0.64, tY - 0.12],
        ];
        stitch(p, cp, thread, true);
      }
      // cargo pockets with flaps
      if (style === 'cargo') {
        for (const sd of [1, -1]) {
          const box = pocketBox(sd);
          stroke(p, box, pal.seam, 0.003, true);
          stitch(
            p,
            box.map(([x, y]) => [x * 0.99, y * 0.995] as P),
            thread,
            true,
          );
          const flap: P[] = [box[0], box[1], [box[1][0], box[1][1] - 0.045], [box[0][0], box[0][1] - 0.045]];
          g.save();
          p.path(flap, true);
          g.fillStyle = 'rgba(0,0,0,0.05)';
          g.fill();
          g.restore();
          stroke(p, [flap[2], flap[3]], 'rgba(0,0,0,0.35)', 0.003);
          button(p, (box[0][0] + box[1][0]) / 2, box[0][1] - 0.035, 0.0065, '#2b2c30');
        }
      }
      // hems
      if (style !== 'jogger') {
        for (const sd of [1, -1] as const) {
          const hem: P[] =
            sd > 0
              ? [
                  [innerHem, bY + 0.022],
                  [outerHem, bY + 0.022],
                ]
              : flipX([
                  [innerHem, bY + 0.022],
                  [outerHem, bY + 0.022],
                ]);
          seam(pal, p, hem, false, -0.01, thread);
          stitch(
            p,
            hem.map(([x, y]) => [x, y - 0.006] as P),
            thread,
          );
        }
      }
      // outseam / inseam hints
      for (const sd of [1, -1] as const) {
        const outS: P[] =
          sd > 0
            ? [
                [outerHem - 0.006, bY + 0.03],
                [hip[0] - 0.007, hip[1]],
                [ww - 0.006, tY - 0.045],
              ]
            : flipX([
                [outerHem - 0.006, bY + 0.03],
                [hip[0] - 0.007, hip[1]],
                [ww - 0.006, tY - 0.045],
              ]);
        stroke(p, outS, 'rgba(0,0,0,0.08)', 0.003);
      }
      wearPaint(p, w, h, base, k.wear, rc.seed, holes);
    },
  });
}
