import * as THREE from 'three';
import { cached, makeCanvas, type Kit, type Vec3 } from '../kit';
import { mixHex, luminance } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/* Handbags and backpacks. The handbag style follows the model's name (satchel, tote,
   bucket, clutch, vanity case, quilted flap bag, saddle/crossbody/hobo) and its material
   (pebbled leather, glossy patent, coated canvas with a repeating pattern, woven). */

const DARK = '#1c1d21';
const GOLD = '#d1b26a';
const SILVER = '#c9ccd1';

type Style = 'satchel' | 'tote' | 'bucket' | 'clutch' | 'vanity' | 'flap' | 'saddle';

function styleOf(name: string): Style {
  if (/Bucket/i.test(name)) return 'bucket';
  if (/Tote/i.test(name)) return 'tote';
  if (/Clutch/i.test(name)) return 'clutch';
  if (/Vanity/i.test(name)) return 'vanity';
  if (/Flap|Classique|Quilted/i.test(name)) return 'flap';
  if (/Saddle|Crossbody|Hobo/i.test(name)) return 'saddle';
  return 'satchel';
}

function variantOf(c: BuildCtx, key: string): string | undefined {
  for (const [k2, v] of c.item.variant) if (k2 === key) return v;
  return undefined;
}

/** Fine pebble grain for leather, as a bump map. */
function grainBump(): THREE.Texture {
  return cached('bag:grain', () => {
    const S = 256;
    const [c, g] = makeCanvas(S);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, S, S);
    let s = 12345;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 1 + rnd() * 2.6;
      const v = 110 + Math.floor(rnd() * 70);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.ellipse(x, y, r, r * (0.7 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
    return t;
  });
}

/** Diamond quilting: padded diamonds shading darker into stitched seams (colour map). */
function quiltMap(hex: string): THREE.Texture {
  return cached(`bag:quilt:${hex}`, () => {
    const S = 256;
    const [c, g] = makeCanvas(S);
    const img = g.createImageData(S, S);
    const base = new THREE.Color(hex);
    const cell = S / 2;
    const fr = (v: number) => v - Math.floor(v);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const v1 = fr((x - y) / cell);
        const v2 = fr((x + y) / cell);
        const d = Math.min(v1, 1 - v1, v2, 1 - v2) * 2; // 0 on a seam … 1 at a diamond's centre
        const puff = 0.62 + 0.5 * Math.min(1, d / 0.75) ** 0.6;
        const hi = Math.max(0, d - 0.55) * 0.22;
        const i = (y * S + x) * 4;
        img.data[i] = Math.min(255, (base.r * puff + hi) * 255);
        img.data[i + 1] = Math.min(255, (base.g * puff + hi) * 255);
        img.data[i + 2] = Math.min(255, (base.b * puff + hi) * 255);
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    // top-stitching along the seams
    g.strokeStyle = mixHex(hex, '#ffffff', 0.25);
    g.globalAlpha = 0.5;
    g.lineWidth = 1.2;
    g.setLineDash([4, 3]);
    for (let i = -2; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * cell, 0);
      g.lineTo(i * cell + S, S);
      g.stroke();
      g.beginPath();
      g.moveTo(i * cell, 0);
      g.lineTo(i * cell - S, S);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** Coated canvas with a small repeating (fictional) pattern of four-point stars and dots. */
function patternMap(hex: string): THREE.Texture {
  return cached(`bag:pattern:${hex}`, () => {
    const S = 256;
    const [c, g] = makeCanvas(S);
    g.fillStyle = hex;
    g.fillRect(0, 0, S, S);
    const ink = mixHex(hex, '#e9c98f', 0.62);
    g.fillStyle = ink;
    const star = (x: number, y: number, r: number) => {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rr = i % 2 ? r * 0.32 : r;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
    };
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const ox = (y % 2) * 32;
        star(x * 64 + ox + 16, y * 64 + 16, 12);
        g.beginPath();
        g.arc(x * 64 + ox + 48, y * 64 + 48, 5, 0, Math.PI * 2);
        g.fill();
      }
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** Basket weave for straw / woven bags. */
function wovenMap(hex: string): THREE.Texture {
  return cached(`bag:woven:${hex}`, () => {
    const S = 256;
    const [c, g] = makeCanvas(S);
    g.fillStyle = mixHex(hex, '#000000', 0.35);
    g.fillRect(0, 0, S, S);
    const n = 8;
    const step = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const horiz = (x + y) % 2 === 0;
        const gr = horiz ? g.createLinearGradient(0, y * step, 0, (y + 1) * step) : g.createLinearGradient(x * step, 0, (x + 1) * step, 0);
        gr.addColorStop(0, mixHex(hex, '#000000', 0.2));
        gr.addColorStop(0.5, mixHex(hex, '#ffffff', 0.15));
        gr.addColorStop(1, mixHex(hex, '#000000', 0.2));
        g.fillStyle = gr;
        g.fillRect(x * step + 1, y * step + 1, step - 2, step - 2);
      }
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

interface BagMats {
  body: THREE.Material;
  /** body material tiled per metre (extrusions and flaps carry UVs in metres) */
  sheet: (wm?: number, hm?: number) => THREE.Material;
  trim: THREE.Material;
  lining: THREE.Material;
  metal: THREE.Material;
  thread: THREE.Material;
  hardwareHex: string;
}

function bagMaterials(c: BuildCtx, style: Style): BagMats {
  const { k, rc, item } = c;
  const material = variantOf(c, 'Material') ?? '';
  const hex = rc.primary;
  const patent = /Patent/i.test(material);
  const canvas = /Canvas/i.test(material);
  const woven = /Woven/i.test(item.name);
  const quilted = style === 'flap' && /Quilted|Classique/i.test(item.name);
  const hardwareHex = luminance(hex) > 0.75 || k.r.chance(0.25) ? SILVER : GOLD;
  const mk = (repU: number, repV: number): THREE.Material => {
    if (patent) return new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 + k.wear * 0.3, metalness: 0 });
    let map: THREE.Texture | null = null;
    if (canvas) map = patternMap(hex);
    else if (woven) map = wovenMap(hex);
    else if (quilted) map = quiltMap(hex);
    if (map) {
      const t = map.clone();
      t.needsUpdate = true;
      t.repeat.set(repU, repV);
      return new THREE.MeshStandardMaterial({ map: t, roughness: woven ? 0.9 : canvas ? 0.55 : 0.5, metalness: 0 });
    }
    const m = k.leather(hex, 0.5);
    if (!m.bumpMap) {
      m.bumpMap = grainBump();
      m.bumpScale = 0.35;
    }
    return m;
  };
  const tile = canvas ? 0.05 : woven ? 0.045 : 0.06;
  const perim = 2 * (c.W + c.D);
  return {
    body: mk(perim / tile, c.H / tile),
    sheet: () => mk(1 / tile, 1 / tile),
    trim: canvas ? k.leather('#c58f5a', 0.55) : woven ? k.leather('#a8693a', 0.55) : k.leather(mixHex(hex, '#000000', 0.18), 0.5),
    lining: new THREE.MeshStandardMaterial({ color: mixHex(hex, luminance(hex) > 0.5 ? '#8a6a4a' : '#3a2a22', 0.55), roughness: 0.95, side: THREE.BackSide }),
    metal: k.metal(hardwareHex, 0.22),
    thread: k.fabric(luminance(hex) > 0.6 ? mixHex(hex, '#000000', 0.25) : '#efe6d2', 'canvas'),
    hardwareHex,
  };
}

/** Points round a rounded rectangle at height y (for piping and zips). */
function rrLoop(w: number, d: number, r: number, y: number, z = 0, segs = 6): Vec3[] {
  const pts: Vec3[] = [];
  const rr = Math.min(r, w / 2 - 1e-4, d / 2 - 1e-4);
  const hx = w / 2 - rr;
  const hz = d / 2 - rr;
  for (const [ox, oz, a0] of [
    [hx, hz, 0],
    [-hx, hz, Math.PI / 2],
    [-hx, -hz, Math.PI],
    [hx, -hz, Math.PI * 1.5],
  ] as const)
    for (let q = 0; q <= segs; q++) {
      const a = a0 + (q / segs) * (Math.PI / 2);
      pts.push([ox + Math.cos(a) * rr, y, z + oz + Math.sin(a) * rr]);
    }
  return pts;
}

/** An arched carry handle from (x0) to (x1) at depth z, rising `rise` above y. */
function handle(k: Kit, x0: number, x1: number, y: number, z: number, rise: number, r: number, mat: THREE.Material, metal: THREE.Material, rings = true): void {
  const pts: Vec3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const a = Math.PI * t;
    pts.push([x0 + (x1 - x0) * (0.5 - Math.cos(a) / 2), y + Math.sin(a) * rise + (t < 0.08 || t > 0.92 ? 0 : r), z]);
  }
  k.tube(pts, r, mat);
  if (rings)
    for (const x of [x0, x1]) {
      k.torus(r * 2.1, r * 0.45, metal, [x, y + r * 0.6, z], [0, Math.PI / 2, 0]);
      k.box(r * 3.2, r * 4.5, r * 1.2, mat, [x, y - r * 1.4, z], r * 0.5);
    }
}

/** A long shoulder or crossbody strap draped up and over. */
function shoulderStrap(k: Kit, xL: number, xR: number, y: number, z: number, height: number, width: number, mat: THREE.Material, chain: THREE.Material | null): void {
  const pts: Vec3[] = [];
  const n = chain ? (k.hq ? 46 : 24) : 20;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = Math.PI * t;
    pts.push([xL + (xR - xL) * (0.5 - Math.cos(a) / 2), y + Math.pow(Math.sin(a), 0.7) * height, z - Math.sin(a) * height * 0.12]);
  }
  if (!chain) {
    k.tube(pts, width / 2, mat);
    return;
  }
  // chain: alternating links along the path, threaded with a leather strip
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const len = curve.getLength();
  const link = width * 1.4;
  const count = Math.min(k.hq ? 90 : 46, Math.floor(len / link));
  // one light link geometry shared by every link
  const linkGeo = new THREE.TorusGeometry(link * 0.55, width * 0.14, 6, k.hq ? 16 : 10);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const m = k.add(linkGeo, chain, [p.x, p.y, p.z]);
    m.castShadow = i % 2 === 0;
    m.scale.set(1, 0.62, 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), tan);
    m.rotateX(i % 2 ? Math.PI / 2 : 0);
  }
  k.tube(pts, width * 0.18, mat);
}

function feet(k: Kit, w: number, d: number, metal: THREE.Material): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.005, 0.0055, 0.004, metal, [sx * w * 0.4, 0.002, sz * d * 0.3], [0, 0, 0], 16);
}

function turnLock(k: Kit, x: number, y: number, z: number, tilt: number, s: number, metal: THREE.Material): void {
  const g = k.group([x, y, z], [tilt, 0, 0]);
  k.box(s * 1.6, s, s * 0.25, metal, [0, 0, 0], s * 0.2, [0, 0, 0], g);
  k.part(k.cyl(s * 0.32, s * 0.32, s * 0.3, metal, [0, 0, s * 0.2], [Math.PI / 2, 0, 0], 20, g));
  k.box(s * 0.9, s * 0.18, s * 0.32, metal, [0, 0, s * 0.33], s * 0.05, [0, 0, 0], g);
}

export function handbag(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const style = styleOf(item.name);
  const M = bagMaterials(c, style);
  const label = (y: number, z: number, tilt: number, w = W * 0.2) => k.plane(w, w * 0.22, k.decal(rc.label, { fg: M.hardwareHex }), [0, y, z], [tilt, 0, 0]);

  if (style === 'tote') {
    const top = H * 1.05;
    const secs = [
      { y: 0, w: W * 0.8, d: D * 0.78, r: D * 0.25 },
      { y: top * 0.5, w: W * 0.9, d: D * 0.66, r: D * 0.22 },
      { y: top, w: W, d: D * 0.52, r: D * 0.18 },
    ];
    k.loft(secs, M.body, [0, 0, 0], [0, 0, 0], undefined, { top: false });
    k.loft(
      secs.map((s) => ({ ...s, w: s.w * 0.975, d: s.d * 0.95, y: Math.max(0.004, s.y - 0.002) })),
      M.lining,
      [0, 0, 0],
      [0, 0, 0],
      undefined,
      { top: false },
    );
    // edge-painted rim and piping round the base
    k.tube([...rrLoop(W, D * 0.52, D * 0.18, top, 0), rrLoop(W, D * 0.52, D * 0.18, top, 0)[0]], 0.0022, M.trim);
    k.tube([...rrLoop(W * 0.8, D * 0.78, D * 0.25, 0.003, 0), rrLoop(W * 0.8, D * 0.78, D * 0.25, 0.003, 0)[0]], 0.0025, M.trim);
    for (const s of [-1, 1]) {
      const zf = s * D * 0.25;
      handle(k, -W * 0.2, W * 0.2, top - 0.02, zf, H * 0.42, 0.0055, M.trim, M.metal, false);
      for (const x of [-W * 0.2, W * 0.2]) k.sphere(0.0028, M.metal, [x, top - 0.026, zf + s * 0.004]);
    }
    label(top * 0.55, D * 0.33 + 0.002, -0.12);
    return;
  }

  if (style === 'bucket') {
    // drum body, gathered at the neck by a drawstring
    const R0 = W * 0.33;
    const R1 = W * 0.38;
    const top = H * 1.15;
    const rows = 26;
    const N = k.hq ? 72 : 40;
    const rings: Vec3[][] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const y = t * top;
      const neck = t > 0.8 ? (t - 0.8) / 0.2 : 0;
      const rad = (R0 + (R1 - R0) * Math.min(1, t / 0.75)) * (1 - 0.16 * Math.sin(neck * Math.PI * 0.5));
      const gathers = 0.05 * neck;
      const ring: Vec3[] = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const rr = rad * (1 + gathers * Math.sin(a * 14)) * (j === 0 ? 0.97 : 1);
        ring.push([Math.cos(a) * rr, y, Math.sin(a) * rr * 0.86]);
      }
      rings.push(ring);
    }
    k.rings(rings, M.body, { top: false });
    // lining seen through the open, loosely gathered mouth
    k.rings(
      rings.map((ring) => ring.map(([x, y, z]) => [x * 0.95, Math.max(0.006, y - 0.003), z * 0.95] as Vec3)),
      M.lining,
      { top: false },
    );
    // stiff base disc and the drawstring
    k.cyl(R0 * 1.01, R0 * 1.01, 0.008, M.trim, [0, 0.004, 0], [0, 0, 0], k.seg * 2, undefined).scale.set(1, 1, 0.86);
    const neckY = top * 0.9;
    const neckR = R1 * (1 - 0.16 * Math.sin(((0.9 - 0.8) / 0.2) * Math.PI * 0.5));
    k.torus(neckR * 1.02, 0.003, M.trim, [0, neckY, 0], [Math.PI / 2, 0, 0]).scale.set(1, 0.86, 1);
    for (const s of [-1, 1]) {
      k.tube(
        [
          [s * 0.006, neckY, neckR * 0.86],
          [s * 0.014, neckY - H * 0.12, neckR * 0.95],
          [s * 0.02, neckY - H * 0.25, neckR * 1.02],
        ],
        0.0025,
        M.trim,
      );
      k.part(k.sphere(0.0055, M.trim, [s * 0.02, neckY - H * 0.26, neckR * 1.02]));
      k.cyl(0.0026, 0.0026, 0.004, M.metal, [s * 0.02, neckY - H * 0.24, neckR * 1.02], [0, 0, 0], 12);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.torus(0.0032, 0.0011, M.metal, [Math.cos(a) * neckR * 1.01, neckY, Math.sin(a) * neckR * 0.87], [0, -a + Math.PI / 2, 0]);
    }
    shoulderStrap(k, -neckR * 0.98, neckR * 0.98, neckY, 0, H * 0.75, 0.012, M.trim, null);
    label(top * 0.42, R1 * 0.86 + 0.001, 0, W * 0.16);
    return;
  }

  if (style === 'clutch') {
    const w = W * 0.95;
    const h = H * 0.62;
    k.loft(
      [
        { y: 0, w, d: D * 0.3, r: 0.01 },
        { y: h * 0.5, w, d: D * 0.32, r: 0.012 },
        { y: h, w: w * 0.98, d: D * 0.16, r: 0.006 },
      ],
      M.body,
    );
    // envelope flap folding down the front to a point, with the clasp at its tip
    const z = D * 0.155;
    const flap = k.extrude(
      [
        [-w * 0.49, h],
        [w * 0.49, h],
        [w * 0.47, h * 0.86],
        [w * 0.06, h * 0.36],
        [-w * 0.06, h * 0.36],
        [-w * 0.47, h * 0.86],
      ],
      0.003,
      M.sheet(w, h),
      [0, 0, z + 0.003],
      [0, 0, 0],
      0.0015,
    );
    flap.rotation.x = -0.08;
    turnLock(k, 0, h * 0.38, z + 0.012, -0.08, 0.012, M.metal);
    return;
  }

  if (style === 'vanity') {
    const w = W * 0.62;
    const h = H * 0.82;
    const d = D * 1.05;
    const r = d * 0.28;
    k.loft(
      [
        { y: 0, w, d, r },
        { y: h * 0.96, w, d, r },
        { y: h, w: w * 0.96, d: d * 0.94, r: r * 0.95 },
      ],
      M.body,
    );
    // zip running round the lid
    const zip = rrLoop(w * 1.004, d * 1.004, r, h * 0.62, 0, 8);
    k.tube([...zip, zip[0]], 0.0018, k.metal(M.hardwareHex, 0.35));
    k.part(k.box(0.006, 0.016, 0.003, M.metal, [w * 0.2, h * 0.58, d / 2 + 0.003], 0.0015));
    handle(k, -w * 0.18, w * 0.18, h, 0, H * 0.32, 0.0055, M.trim, M.metal);
    for (const y of [0.004, h * 0.3]) k.tube([...rrLoop(w * 1.006, d * 1.006, r, y, 0), rrLoop(w * 1.006, d * 1.006, r, y, 0)[0]], 0.0018, M.trim);
    label(h * 0.3 + 0.012, d / 2 + 0.0012, 0, w * 0.3);
    return;
  }

  if (style === 'saddle') {
    // half-moon body: flat top, deeply rounded bottom, soft bevelled edges
    const w = W * 0.82;
    const h = H * (/Hobo/i.test(item.name) ? 1.05 : 0.9);
    const outline = k.smooth(
      [
        [-w * 0.5, h],
        [-w * 0.52, h * 0.55],
        [-w * 0.38, h * 0.12],
        [0, 0],
        [w * 0.38, h * 0.12],
        [w * 0.52, h * 0.55],
        [w * 0.5, h],
        [0, h * 0.97],
      ],
      k.hq ? 64 : 36,
    );
    const dd = D * 0.55;
    k.extrude(outline, dd, M.sheet(w, h), [0, 0.012, 0], [0, 0, 0], Math.min(0.016, dd * 0.3));
    // front flap following the curve, closed with a strap and buckle
    const flapOut = k.smooth(
      [
        [-w * 0.5, h * 1.0],
        [-w * 0.49, h * 0.6],
        [-w * 0.3, h * 0.28],
        [0, h * 0.2],
        [w * 0.3, h * 0.28],
        [w * 0.49, h * 0.6],
        [w * 0.5, h * 1.0],
      ],
      k.hq ? 48 : 28,
    );
    k.extrude(flapOut, 0.003, M.trim, [0, 0.014, dd / 2 + Math.min(0.016, dd * 0.3) + 0.002], [0, 0, 0], 0.0015);
    k.box(0.016, h * 0.42, 0.003, M.trim, [0, h * 0.48, dd / 2 + Math.min(0.016, dd * 0.3) + 0.006], 0.001);
    k.torus(0.009, 0.0016, M.metal, [0, h * 0.3, dd / 2 + Math.min(0.016, dd * 0.3) + 0.008]);
    shoulderStrap(k, -w * 0.5, w * 0.5, h + 0.012, 0, H * 1.0, 0.016, M.trim, null);
    label(h * 0.62, dd / 2 + Math.min(0.016, dd * 0.3) + 0.0036, 0, w * 0.18);
    return;
  }

  // structured body shared by the flap bag and the satchel
  const flapBag = style === 'flap';
  const top = H * (flapBag ? 0.82 : 0.9);
  const wB = W * (flapBag ? 0.86 : 1);
  const dB = D * (flapBag ? 0.62 : 1);
  const secs = [
    { y: 0.006, w: wB, d: dB, r: dB * 0.3 },
    { y: top * 0.55, w: wB * 0.96, d: dB * 0.88, r: dB * 0.28 },
    { y: top, w: wB * (flapBag ? 0.96 : 0.86), d: dB * (flapBag ? 0.7 : 0.6), r: dB * 0.2 },
  ];
  k.loft(secs, M.body);
  k.tube([...rrLoop(wB * 1.01, dB * 1.01, dB * 0.3, 0.007, 0), rrLoop(wB * 1.01, dB * 1.01, dB * 0.3, 0.007, 0)[0]], 0.0028, M.trim);
  // front flap down over the top of the face, following its slope
  const frontTop = (secs[2].d / 2) * 1.0;
  const frontMid = secs[1].d / 2;
  const slope = Math.atan2(frontMid - frontTop, top - secs[1].y);
  const flapH = top * (flapBag ? 0.62 : 0.5);
  const fw = secs[2].w * 0.98;
  const fr = Math.min(fw * 0.12, flapH * 0.3);
  const flapShape: [number, number][] = [
    [-fw / 2, 0],
    [fw / 2, 0],
    ...Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return [fw / 2 - fr + Math.cos(a) * fr, -flapH + fr - Math.sin(a) * fr] as [number, number];
    }),
    ...Array.from({ length: 7 }, (_, i) => {
      const a = Math.PI / 2 + (i / 6) * (Math.PI / 2);
      return [-fw / 2 + fr + Math.cos(a) * fr, -flapH + fr - Math.sin(a) * fr] as [number, number];
    }),
  ];
  const flapGroup = k.group([0, top + 0.002, frontTop + 0.0025], [slope, 0, 0]);
  k.extrude(flapShape, 0.0035, flapBag ? M.sheet(fw, flapH) : M.trim, [0, 0, 0], [0, 0, 0], 0.0016, flapGroup);
  // the flap wraps over the top edge to the back
  k.box(fw, 0.004, secs[2].d * 0.7, flapBag ? M.sheet(fw, flapH) : M.trim, [0, top + 0.002, frontTop - secs[2].d * 0.35], 0.0018);
  turnLock(k, 0, top + 0.002 - flapH * 0.86 * Math.cos(slope), frontTop + 0.006 + flapH * 0.86 * Math.sin(slope), slope, flapBag ? 0.014 : 0.012, M.metal);
  if (flapBag) {
    shoulderStrap(k, -secs[2].w * 0.47, secs[2].w * 0.47, top - 0.01, 0, H * 1.25, 0.012, M.trim, M.metal);
  } else {
    handle(k, -W * 0.2, W * 0.2, top + 0.004, 0, H * 0.4, 0.0062, M.trim, M.metal);
    feet(k, wB, dB, M.metal);
    // side gussets: a vertical crease on each end
    for (const s of [-1, 1])
      k.tube(
        [
          [s * wB * 0.49, 0.02, 0],
          [s * secs[1].w * 0.505, top * 0.55, 0],
          [s * secs[2].w * 0.51, top - 0.004, 0],
        ],
        0.0012,
        M.trim,
      );
  }
  label(top * 0.28, frontMid + (frontMid - frontTop) * -0.2 + 0.0035, -slope * 0.5, wB * 0.18);
}

export function backpack(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const name = item.name;
  const roll = /Rolltop/i.test(name);
  const sling = /Sling/i.test(name);
  const fab = k.fabric(rc.primary, 'canvas');
  const fab2 = k.fabric(rc.secondary === rc.primary ? mixHex(rc.primary, '#000000', 0.2) : rc.secondary, 'canvas');
  const web = k.fabric(DARK, 'canvas');
  const zipMat = k.metal('#2a2b2e', 0.4);
  const pullMat = k.metal('#b9bcc2', 0.3);
  if (sling) {
    // teardrop sling: rounded body with a single diagonal strap
    const w = W * 0.62;
    const h = H * 0.62;
    const d = D * 0.55;
    k.loft(
      [
        { y: 0, w: w * 0.7, d: d * 0.6, r: d * 0.28 },
        { y: h * 0.25, w, d, r: d * 0.45 },
        { y: h * 0.75, w: w * 0.85, d: d * 0.9, r: d * 0.42 },
        { y: h, w: w * 0.4, d: d * 0.5, r: d * 0.24 },
      ],
      fab,
    );
    const z = rrLoop(w * 0.8, d * 1.02, d * 0.4, h * 0.6, 0, 6).filter((p) => p[2] > 0);
    k.tube(z, 0.002, zipMat);
    k.part(k.box(0.008, 0.022, 0.003, pullMat, [w * 0.3, h * 0.56, d * 0.5], 0.002));
    k.tube(
      [
        [-w * 0.3, h * 0.95, -d * 0.4],
        [-w * 0.6, h * 1.4, -d * 0.6],
        [w * 0.4, h * 1.25, -d * 0.7],
        [w * 0.45, h * 0.1, -d * 0.4],
      ],
      0.008,
      web,
    );
    k.plane(w * 0.3, w * 0.1, k.printed(rc.label, { bg: '#1c1c1c', fg: '#ffffff', w: 256, h: 96 }), [0, h * 0.35, d * 0.5 + 0.002], [-0.1, 0, 0]);
    return;
  }
  const bodyTop = roll ? H * 0.8 : H * 0.9;
  const d = D * 0.62;
  const secs = [
    { y: 0, w: W * 0.88, d: d * 0.85, r: d * 0.3 },
    { y: H * 0.08, w: W * 0.97, d, r: d * 0.35 },
    { y: bodyTop * 0.7, w: W, d: d * 1.02, r: d * 0.38 },
    { y: bodyTop, w: W * 0.94, d: d * 0.9, r: d * 0.4 },
  ];
  if (!roll) secs.push({ y: H * 0.97, w: W * 0.74, d: d * 0.72, r: d * 0.34 }, { y: H, w: W * 0.4, d: d * 0.45, r: d * 0.22 });
  k.loft(secs, fab, [0, 0, -D * 0.06]);
  // reinforced base panel
  k.loft(
    [
      { y: 0, w: W * 0.885, d: d * 0.855, r: d * 0.3 },
      { y: H * 0.07, w: W * 0.975, d: d * 1.008, r: d * 0.35 },
    ],
    web,
    [0, 0, -D * 0.06],
    [0, 0, 0],
    undefined,
    { top: false },
  );
  if (roll) {
    // rolled closure with a buckle strap down the front
    k.cyl(d * 0.32, d * 0.32, W * 0.9, fab2, [0, bodyTop + d * 0.2, -D * 0.06], [0, 0, Math.PI / 2], k.seg);
    k.box(0.025, H * 0.3, 0.004, web, [0, bodyTop - H * 0.08, -D * 0.06 + d * 0.52], 0.002);
    k.part(k.box(0.032, 0.026, 0.008, k.plastic('#151517', 0.4), [0, bodyTop - H * 0.2, -D * 0.06 + d * 0.53], 0.003));
  } else {
    // main zip arcing over the top
    const arc: Vec3[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI * (i / 20);
      arc.push([-Math.cos(a) * W * 0.47, bodyTop * 0.72 + Math.sin(a) * (H - bodyTop * 0.72) * 0.98, -D * 0.06 + d * 0.32]);
    }
    k.tube(arc, 0.0022, zipMat);
    for (const i of [6, 14]) k.part(k.box(0.009, 0.024, 0.004, pullMat, [arc[i][0], arc[i][1] - 0.012, arc[i][2] + 0.004], 0.002));
    // grab handle
    k.torus(W * 0.1, 0.006, web, [0, H * 0.985, -D * 0.06 - d * 0.18], [0, 0, 0], Math.PI);
  }
  // front pocket: a lofted panel with its own zip
  const pz = -D * 0.06 + d * 0.5;
  k.loft(
    [
      { y: H * 0.1, w: W * 0.78, d: D * 0.14, r: D * 0.06, z: pz },
      { y: H * 0.42, w: W * 0.76, d: D * 0.16, r: D * 0.07, z: pz },
      { y: H * 0.48, w: W * 0.7, d: D * 0.06, r: D * 0.03, z: pz - D * 0.02 },
    ],
    fab2,
  );
  k.tube(
    Array.from({ length: 9 }, (_, i) => [-W * 0.34 + (W * 0.68 * i) / 8, H * 0.43, pz + D * 0.075] as Vec3),
    0.002,
    zipMat,
  );
  k.part(k.box(0.009, 0.024, 0.004, pullMat, [W * 0.26, H * 0.41, pz + D * 0.085], 0.002));
  // side mesh bottle pocket
  k.loft(
    [
      { y: H * 0.04, w: W * 0.06, d: d * 0.7, r: W * 0.03, z: -D * 0.06 },
      { y: H * 0.34, w: W * 0.08, d: d * 0.74, r: W * 0.04, z: -D * 0.06 },
    ],
    k.fabric(DARK, 'mesh'),
    [W * 0.49, 0, 0],
    [0, 0, 0],
    undefined,
    { top: false },
  );
  // compression straps and padded shoulder straps behind
  for (const s of [-1, 1]) {
    k.box(0.004, 0.02, d * 0.5, web, [s * W * 0.5, H * 0.55, -D * 0.06], 0.002);
    k.tube(
      [
        [s * W * 0.22, H * 0.86, -D * 0.06 - d * 0.48],
        [s * W * 0.3, H * 0.55, -D * 0.06 - d * 0.62],
        [s * W * 0.32, H * 0.15, -D * 0.06 - d * 0.5],
      ],
      0.014,
      web,
    );
  }
  k.plane(W * 0.3, W * 0.1, k.printed(rc.label, { bg: '#1c1c1c', fg: '#ffffff', w: 256, h: 96 }), [0, H * 0.27, pz + D * 0.071], [0, 0, 0]);
}

export function bag(c: BuildCtx) {
  if (c.rc.shape === 'backpack') backpack(c);
  else handbag(c);
}
