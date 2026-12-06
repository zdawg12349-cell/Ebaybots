import * as THREE from 'three';
import type { Kit } from '../kit';
import { mixHex, luminance } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/* Mice, game controllers (pads, arcade sticks, adaptive) and home consoles, modelled from
   real product anatomy: sculpted shells with button seams, wheels, thumbsticks in wells,
   vents, ports and status lights. Front of a mouse and the grips of a pad face +z. */

const DARK = '#1c1d21';
const SEAM = '#0b0b0d';

const ink = (hex: string, amt = 0.55) => mixHex(hex, luminance(hex) > 0.5 ? '#000000' : '#ffffff', amt);
const glow = (hex: string, intensity = 0.9) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: intensity, roughness: 0.3 });

/** Mirror-symmetric outline from one half (x ≥ 0), front (+z) to back. */
function mirrored(half: [number, number][]): [number, number][] {
  const right = half.filter(([x]) => x > 1e-6);
  const left = right
    .slice()
    .reverse()
    .map(([x, z]) => [-x, z] as [number, number]);
  const centre = half.filter(([x]) => x <= 1e-6);
  return [...centre.slice(0, 1), ...right, ...centre.slice(1), ...left];
}

/** Half-width of a footprint outline at depth z, on one side (-1 left, +1 right). */
function halfWidthAt(outline: [number, number][], z: number, side: -1 | 1): number {
  let best = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x1, z1] = outline[i];
    const [x2, z2] = outline[(i + 1) % outline.length];
    if ((z1 - z) * (z2 - z) > 0 || z1 === z2) continue;
    const x = x1 + ((x2 - x1) * (z - z1)) / (z2 - z1);
    if (Math.sign(x) === side) best = Math.max(best, Math.abs(x));
  }
  return best;
}

/* ───────────────────────── mice ───────────────────────── */

export function mouse(c: BuildCtx) {
  const { k, rc, item } = c;
  const W = c.W;
  const D = c.D;
  const name = item.name;
  const shellMat = k.plastic(rc.primary, 0.38);
  const baseMat = k.plastic(mixHex(rc.primary, '#000000', luminance(rc.primary) > 0.5 ? 0.12 : 0.35), 0.6);
  const seamMat = k.plastic(SEAM, 0.7, { wear: 0 });
  if (rc.shape === 'vertical') return verticalMouse(c, shellMat, seamMat);
  const mini = /Travel|Mini/i.test(name);
  const ergo = /Pro Wireless|MMO/i.test(name);
  const H = c.H * (mini ? 0.82 : 1);
  // footprint: narrower over the buttons, a waist for the grip, widest under the palm
  const outline = k.smooth(
    ergo
      ? [
          [-0.36 * W, 0.49 * D],
          [0.04 * W, 0.5 * D],
          [0.4 * W, 0.46 * D],
          [0.44 * W, 0.1 * D],
          [0.5 * W, -0.22 * D],
          [0.4 * W, -0.44 * D],
          [0, -0.5 * D],
          [-0.42 * W, -0.42 * D],
          [-0.5 * W, -0.12 * D],
          [-0.42 * W, 0.12 * D],
          [-0.44 * W, 0.36 * D],
        ]
      : mirrored([
          [0, 0.5 * D],
          [0.36 * W, 0.47 * D],
          [0.43 * W, 0.22 * D],
          [0.42 * W, 0.02 * D],
          [0.49 * W, -0.24 * D],
          [0.4 * W, -0.44 * D],
          [0, -0.5 * D],
        ]),
    k.hq ? 72 : 40,
  );
  const base = H * 0.13;
  const peakZ = -0.1 * D;
  const top = H - base;
  const body = k.shell(
    outline,
    {
      base,
      skirt: base * 0.55,
      n: 2.3,
      height: (x, z) => {
        const along = 0.42 + 0.58 * Math.exp(-(((z - peakZ) / (0.44 * D)) ** 2));
        // ergonomic shapes lean down to the right (the hand's natural tilt)
        const lean = ergo ? 1 - 0.18 * (x / W + 0.5) : 1;
        return top * along * lean * 1.06;
      },
    },
    shellMat,
  );
  // flat base plate (a contrasting band all round the bottom)
  const plate = outline.map(([x, z]) => [x * 0.985, z * 0.985] as [number, number]);
  k.extrude(plate, base * 0.42, baseMat, [0, base * 0.21, 0], [Math.PI / 2, 0, 0], base * 0.12);

  // primary buttons: the split down the middle and the line where they meet the palm
  const split = 0.0;
  const btnEnd = 0.02 * D;
  const sr = Math.max(0.00028, W * 0.0055);
  const zs: [number, number][] = [];
  for (let i = 0; i <= 10; i++) zs.push([split, 0.495 * D - (i / 10) * (0.495 * D - btnEnd)]);
  k.seam(body, zs, sr, seamMat, -sr * 0.4);
  const across: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const x = (-0.37 + (0.74 * i) / 16) * W;
    across.push([x, btnEnd + 0.1 * D * (x / (0.37 * W)) ** 2]);
  }
  k.seam(body, across, sr, seamMat, -sr * 0.4);
  // scroll wheel sitting in its slot
  const wz = 0.3 * D;
  const wy = k.surfaceY(body, 0, wz);
  k.box(W * 0.12, H * 0.04, D * 0.16, k.plastic(SEAM, 0.8, { wear: 0 }), [0, wy - H * 0.012, wz], W * 0.03);
  const wheelR = Math.min(H * 0.24, D * 0.075);
  const wheel = k.group([0, wy - wheelR * 0.45, wz]);
  k.cyl(wheelR, wheelR, W * 0.09, k.rubber('#2a2b2f', 0.75), [0, 0, 0], [0, 0, Math.PI / 2], k.hq ? 40 : 20, wheel);
  // grip ridges round the wheel
  const ridges = k.hq ? 22 : 12;
  for (let i = 0; i < ridges; i++) {
    const a = (i / ridges) * Math.PI * 2;
    k.box(W * 0.092, wheelR * 0.08, wheelR * 0.14, k.rubber('#202124', 0.8), [0, Math.sin(a) * wheelR, Math.cos(a) * wheelR], 0, [-a, 0, 0], wheel);
  }
  k.part(wheel);
  // DPI / mode button behind the wheel
  const dz = 0.13 * D;
  const dpi = k.box(W * 0.07, H * 0.05, D * 0.05, k.plastic(ergo ? rc.accent : DARK, 0.45), [0, 0, 0], W * 0.02);
  k.place(body, dpi, 0, dz, H * 0.005);
  k.part(dpi);
  // thumb buttons on the left flank
  const nSide = /MMO/i.test(name) ? 12 : mini ? 0 : 2;
  if (nSide === 2) {
    for (const [i, z] of [0.1, -0.08].entries()) {
      const hw = halfWidthAt(outline, z * D, -1);
      const b = k.box(W * 0.06, H * 0.12, D * 0.17, k.plastic(mixHex(rc.primary, '#000000', 0.15), 0.4), [-hw + W * 0.035, H * 0.36 - i * H * 0.01, z * D], W * 0.025, [0, 0, -0.35]);
      k.part(b);
    }
  } else if (nSide === 12) {
    for (let r2 = 0; r2 < 3; r2++)
      for (let q = 0; q < 4; q++) {
        const z = D * (0.14 - q * 0.08);
        const hw = halfWidthAt(outline, z, -1);
        const b = k.box(W * 0.05, H * 0.085, D * 0.065, k.plastic(q % 2 ? DARK : mixHex(DARK, '#ffffff', 0.12), 0.45), [-hw + W * 0.03 - r2 * W * 0.012, H * (0.24 + r2 * 0.1), z], W * 0.012, [
          0,
          0,
          -0.3 - r2 * 0.12,
        ]);
        if (k.r.chance(0.3)) k.part(b);
      }
  }
  // ultralight shells are drilled through
  if (/Ultralight/i.test(name)) {
    const cell = W * 0.011;
    for (const [x, z, w, d] of [
      [0, -0.2, 0.6, 0.3],
      [-0.2, 0.33, 0.24, 0.2],
      [0.2, 0.33, 0.24, 0.2],
      [0, 0.1, 0.5, 0.12],
    ] as const) {
      const holes = k.flat(W * w, D * d, k.grille('hex', W * w, D * d, cell));
      k.place(body, holes, x * W, z * D, 0.0004);
    }
  }
  // brand on the palm, a status light on gaming models
  const logo = k.flat(W * 0.38, W * 0.1, k.decal(rc.label, { fg: ink(rc.primary, 0.45) }));
  k.place(body, logo, 0, -0.24 * D, 0.0003);
  if (ergo || /Pro|Gaming|Ultralight/i.test(name)) {
    const strip = k.flat(W * 0.06, D * 0.16, glow(rc.accent, 0.85));
    k.place(body, strip, 0, -0.44 * D + D * 0.08, 0.0003);
  }
}

function verticalMouse(c: BuildCtx, shellMat: THREE.Material, seamMat: THREE.Material) {
  const { k, rc, W, D } = c;
  // a regular mouse body rolled onto its side (handshake grip), sitting on a flat base:
  // every cross-section is a full superellipse turned by `roll`, flattened where it meets
  // the desk; the old top becomes the steep button face on the right
  const roll = -1.2;
  const a0 = W * 0.72;
  const b0 = Math.max(c.H, W * 0.6) * 0.62;
  const M = k.hq ? 30 : 18;
  const N = k.hq ? 56 : 32;
  const ex = 2.6;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const flatCut = b0 * 0.16;
  const ringsAt = (zf: number) => {
    // zf: -1 back … +1 front
    const end = Math.pow(Math.max(0, 1 - zf * zf), 0.3);
    const along = 0.72 + 0.28 * Math.exp(-(((zf + 0.15) / 0.75) ** 2));
    return { a: a0 * end * (0.92 + 0.08 * along), b: b0 * end * along };
  };
  const vRadius = Math.sqrt((a0 * sinR) ** 2 + (b0 * cosR) ** 2);
  const cy = vRadius - flatCut;
  const point = (t: number, zf: number): THREE.Vector3 => {
    const { a, b } = ringsAt(zf);
    const ct = Math.cos(t);
    const st = Math.sin(t);
    const lx = a * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / ex);
    const ly = b * Math.sign(st) * Math.pow(Math.abs(st), 2 / ex);
    const x = lx * cosR - ly * sinR;
    const y = lx * sinR + ly * cosR + cy;
    return new THREE.Vector3(x, Math.max(0, y), zf * D * 0.5);
  };
  const rings: [number, number, number][][] = [];
  for (let j = 0; j <= M; j++) {
    const zf = -0.999 + (1.998 * j) / M;
    const ring: [number, number, number][] = [];
    for (let i = 0; i < N; i++) ring.push(point((i / N) * Math.PI * 2, zf).toArray() as [number, number, number]);
    rings.push(ring);
  }
  k.rings(rings, shellMat);
  // contrasting base where it meets the desk
  const footprint: [number, number][] = [];
  for (let j = 0; j <= 24; j++) {
    const zf = -0.98 + (1.96 * j) / 24;
    // the widest flat extent of this section on the ground
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < 64; i++) {
      const p = point((i / 64) * Math.PI * 2, zf);
      if (p.y <= 1e-5) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
      }
    }
    if (minX < maxX) footprint.push([maxX, zf * D * 0.5]);
    if (minX < maxX) footprint.unshift([minX, zf * D * 0.5]);
  }
  if (footprint.length > 6) {
    k.extrude(
      footprint.map(([x, z]) => [x * 1.02, z * 1.01] as [number, number]),
      0.004,
      k.plastic('#2a2b2f', 0.55),
      [0, 0.002, 0],
      [Math.PI / 2, 0, 0],
      0.001,
    );
  }
  // a frame on the surface at local angle t: +y along the outward normal, z along the body
  const frame = (t: number, zf: number, liftBy = 0) => {
    const p = point(t, zf);
    const tan = point(t + 0.01, zf)
      .sub(point(t - 0.01, zf))
      .normalize();
    const n = new THREE.Vector3(tan.y, -tan.x, 0); // outward: the loop runs counter-clockwise
    const g = k.group([p.x, p.y, p.z], [0, 0, Math.atan2(-n.x, n.y)]);
    g.translateY(liftBy);
    return g;
  };
  const sr = Math.max(0.0003, W * 0.006);
  const surf = (t: number, zf: number) => {
    const p = point(t, zf);
    const tan = point(t + 0.01, zf)
      .sub(point(t - 0.01, zf))
      .normalize();
    // outward normal: tangent turned a quarter (rings run counter-clockwise in local angle)
    const n = new THREE.Vector3(tan.y, -tan.x, 0);
    return p.addScaledVector(n, -sr * 0.3).toArray() as [number, number, number];
  };
  // the button face: split down the middle, ending in a curved line across
  const split = 1.78;
  const zEnd = -0.08;
  // glossy button panels proud of the shell, in a contrasting tone
  {
    const t0 = 0.95;
    const t1 = 2.6;
    const cols = 18;
    const rows = 14;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const zf = zEnd + ((0.985 - zEnd) * j) / rows;
      for (let i = 0; i <= cols; i++) {
        const t = t0 + ((t1 - t0) * i) / cols;
        // the back edge of the panels curves like the seam across
        const zBack = zEnd - 0.08 * Math.cos(((i / cols) * 2 - 1) * 1.3);
        const zz = Math.max(zf, zBack + (0.985 - zBack) * (j / rows));
        const p = point(t, zz);
        const tan = point(t + 0.01, zz)
          .sub(point(t - 0.01, zz))
          .normalize();
        p.addScaledVector(new THREE.Vector3(tan.y, -tan.x, 0), 0.0006);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i;
        idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const panelHex =
      luminance(rc.primary) > 0.6 ? '#9da3ad' : rc.secondary !== rc.primary && Math.abs(luminance(rc.secondary) - luminance(rc.primary)) > 0.15 ? rc.secondary : mixHex(rc.primary, '#6a6f78', 0.45);
    const pm = new THREE.MeshPhysicalMaterial({ color: panelHex, roughness: 0.25, clearcoat: 0.6, side: THREE.DoubleSide });
    k.add(g, pm);
  }
  k.tube(
    Array.from({ length: 10 }, (_, i) => surf(split, 0.97 - (i / 9) * (0.97 - zEnd))),
    sr,
    seamMat,
  );
  k.tube(
    Array.from({ length: 14 }, (_, i) => surf(0.95 + (1.65 * i) / 13, zEnd - 0.08 * Math.cos(((i / 13) * 2 - 1) * 1.3))),
    sr,
    seamMat,
  );
  // wheel set in just below the ridge
  const wheel = frame(2.32, 0.42);
  const wr = b0 * 0.2;
  k.box(W * 0.13, wr * 0.8, wr * 2.6, k.plastic(SEAM, 0.8, { wear: 0 }), [0, -wr * 0.3, 0], W * 0.03, [0, 0, 0], wheel);
  k.cyl(wr, wr, W * 0.1, k.rubber('#2a2b2f', 0.75), [0, -wr * 0.25, 0], [0, 0, Math.PI / 2], k.hq ? 36 : 18, wheel);
  k.part(wheel);
  // thumb buttons on the left face
  for (const zf of [0.3, -0.02]) {
    const g = frame(3.85, zf);
    k.part(k.box(W * 0.13, W * 0.05, D * 0.14, k.plastic(DARK, 0.45), [0, W * 0.006, 0], W * 0.02, [0, 0, 0], g));
  }
  // brand on the thumb side, toward the back
  const lg = frame(3.6, -0.5, 0.0004);
  const logo = k.flat(W * 0.42, W * 0.1, k.decal(rc.label, { fg: ink(rc.primary, 0.45) }), lg);
  logo.rotation.y = Math.PI / 2;
  // turn it so the photo sees the button face and its length, as product shots do
  k.root.rotation.y = -0.85;
}

/* ───────────────────────── controllers ───────────────────────── */

/** A thumbstick: dark well, shaft and a dished, knurled rubber cap. */
function thumbstick(k: Kit, body: THREE.Mesh, x: number, z: number, r: number, capHex = '#202124'): void {
  const g = k.group();
  k.place(body, g, x, z, -r * 0.08);
  k.cyl(r * 1.35, r * 1.35, r * 0.18, k.plastic('#141416', 0.55, { wear: 0.4 }), [0, r * 0.02, 0], [0, 0, 0], k.seg, g);
  k.torus(r * 1.32, r * 0.08, k.plastic('#0e0e10', 0.5), [0, r * 0.1, 0], [Math.PI / 2, 0, 0], Math.PI * 2, g);
  k.cyl(r * 0.42, r * 0.5, r * 0.7, k.plastic('#151517', 0.5), [0, r * 0.45, 0], [0, 0, 0], 20, g);
  const cap = k.group([0, r * 0.75, 0], [0, 0, 0], g);
  k.lathe(
    [
      [0, r * 0.52],
      [r * 0.55, r * 0.44],
      [r * 0.86, r * 0.5],
      [r, r * 0.42],
      [r, r * 0.14],
      [r * 0.78, 0],
      [0, 0],
    ],
    k.rubber(capHex, 0.8),
    [0, 0, 0],
    [0, 0, 0],
    cap,
  );
  // knurled rim
  const ticks = k.hq ? 28 : 14;
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    k.box(r * 0.08, r * 0.24, r * 0.05, k.rubber(mixHex(capHex, '#000000', 0.3), 0.85), [Math.cos(a) * r * 1.0, r * 0.28, Math.sin(a) * r * 1.0], 0, [0, -a, 0], cap);
  }
  k.part(cap);
}

function dpad(k: Kit, body: THREE.Mesh, x: number, z: number, s: number, hex = '#1a1b1e'): void {
  const g = k.group();
  k.place(body, g, x, z, -s * 0.02);
  k.cyl(s * 0.78, s * 0.78, s * 0.06, k.plastic('#141416', 0.55, { wear: 0.4 }), [0, 0, 0], [0, 0, 0], k.seg, g);
  const a = s * 0.21;
  const b = s * 0.62;
  const cr = a * 0.45;
  const cross: [number, number][] = [
    [-a, -b + cr],
    [-a + cr, -b],
    [a - cr, -b],
    [a, -b + cr],
    [a, -a],
    [b - cr, -a],
    [b, -a + cr],
    [b, a - cr],
    [b - cr, a],
    [a, a],
    [a, b - cr],
    [a - cr, b],
    [-a + cr, b],
    [-a, b - cr],
    [-a, a],
    [-b + cr, a],
    [-b, a - cr],
    [-b, -a + cr],
    [-b + cr, -a],
    [-a, -a],
  ];
  const cr2 = k.extrude(cross, s * 0.1, k.plastic(hex, 0.42), [0, s * 0.1, 0], [Math.PI / 2, 0, 0], s * 0.03, g);
  k.part(cr2);
  k.cyl(s * 0.12, s * 0.12, s * 0.02, k.plastic(mixHex(hex, '#000000', 0.3), 0.5), [0, s * 0.17, 0], [0, 0, 0], 16, g);
}

function faceButtons(k: Kit, body: THREE.Mesh, x: number, z: number, s: number, colors: string[], dark: boolean): void {
  const pos: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  pos.forEach(([dx, dz], i) => {
    const g = k.group();
    k.place(body, g, x + dx * s, z + dz * s, -s * 0.05);
    const r = s * 0.48;
    k.cyl(r * 1.12, r * 1.12, r * 0.12, k.plastic('#111113', 0.55, { wear: 0.3 }), [0, 0, 0], [0, 0, 0], 24, g);
    const btnMat = dark ? k.plastic('#1b1c1f', 0.3, { clearcoat: 0.6 }) : k.plastic(colors[i], 0.22, { clearcoat: 0.8 });
    const btn = k.group([0, r * 0.12, 0], [0, 0, 0], g);
    k.cyl(r, r, r * 0.35, btnMat, [0, r * 0.18, 0], [0, 0, 0], 24, btn);
    k.sphere(r, btnMat, [0, r * 0.35, 0], [1, 0.32, 1], btn);
    if (dark) {
      const dot = k.flat(r * 0.9, r * 0.9, k.decal('●', { fg: colors[i], w: 64, h: 64 }), btn);
      dot.position.y = r * 0.68;
    }
    k.part(btn);
  });
}

export function controller(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  if (rc.shape === 'retro') return retroPad(c);
  if (/Fight Stick/i.test(item.name)) return fightStick(c);
  if (/Adaptive/i.test(item.name)) return adaptivePad(c);
  const pro = rc.shape === 'pro';
  const mat = k.plastic(rc.primary, pro ? 0.5 : 0.4);
  const sec = k.plastic(rc.secondary === rc.primary ? mixHex(rc.primary, '#000000', 0.25) : rc.secondary, 0.4);
  const darkTrim = k.plastic(luminance(rc.primary) > 0.5 ? '#26272b' : mixHex(rc.primary, '#000000', 0.35), 0.5);
  // main body: a sculpted bean, wide at the shoulders, tapering toward the grips
  const outline = k.smooth(
    mirrored([
      [0, 0.2 * D],
      [0.2 * W, 0.23 * D],
      [0.39 * W, 0.17 * D],
      [0.47 * W, -0.08 * D],
      [0.44 * W, -0.34 * D],
      [0.3 * W, -0.46 * D],
      [0, -0.43 * D],
    ]),
    k.hq ? 80 : 44,
  );
  const base = H * 0.36;
  const bodyH = H * 0.24;
  const body = k.shell(
    outline,
    {
      base,
      skirt: H * 0.1,
      n: 2.6,
      height: (x, z) => bodyH * (0.82 + 0.18 * Math.cos((x / W) * Math.PI * 1.3)) * (1 - 0.15 * Math.max(0, z / D)),
    },
    mat,
  );
  // under-shell, slightly darker, so the body reads as two halves
  k.shell(
    outline.map(([x, z]) => [x * 0.97, z * 0.97] as [number, number]),
    { base: base - H * 0.1, height: () => H * 0.09, n: 2 },
    darkTrim,
    [0, 0, 0],
    [0, 0, 0],
    undefined,
    [1, -1, 1],
  ).position.y = (base - H * 0.1) * 2;
  // grips: long ellipsoids swept back and down, splayed outward
  for (const s of [-1, 1]) {
    // the grip grows out of the body: a broad root blending into a long, tapering handle
    const root = k.sphere(1, mat, [s * 0.29 * W, base + H * 0.02, 0.0], [0.15 * W, 0.2 * H, 0.24 * D]);
    root.rotation.set(0.3, s * 0.25, 0);
    const g = k.sphere(1, mat, [s * 0.3 * W, base - H * 0.04, 0.13 * D], [0.112 * W, 0.2 * H, 0.38 * D]);
    g.rotation.set(0.58, s * 0.3, 0);
  }
  const stickR = W * 0.068;
  if (pro) {
    dpad(k, body, -0.25 * W, -0.15 * D, W * 0.13);
    faceButtons(k, body, 0.25 * W, -0.15 * D, W * 0.052, ['#4fd18b', '#ff5a5f', '#5aa7ff', '#ffd23f'], true);
    thumbstick(k, body, -0.13 * W, 0.08 * D, stickR);
    thumbstick(k, body, 0.13 * W, 0.08 * D, stickR);
    // touchpad and light bar
    const tp = k.box(W * 0.3, H * 0.03, D * 0.22, k.plastic(mixHex(rc.primary, '#000000', 0.12), 0.25, { clearcoat: 0.5 }), [0, 0, 0], W * 0.02);
    k.place(body, tp, 0, -0.27 * D, -H * 0.006);
    const bar = k.box(W * 0.28, H * 0.012, D * 0.012, glow(rc.accent, 0.9), [0, k.surfaceY(body, 0, -0.395 * D) - H * 0.02, -0.405 * D], H * 0.005);
    bar.rotation.x = -0.6;
  } else {
    thumbstick(k, body, -0.25 * W, -0.14 * D, stickR);
    dpad(k, body, -0.13 * W, 0.08 * D, W * 0.13);
    faceButtons(k, body, 0.25 * W, -0.14 * D, W * 0.052, ['#3bb273', '#e04b4b', '#3b7ae0', '#e8c33a'], false);
    thumbstick(k, body, 0.13 * W, 0.08 * D, stickR);
  }
  // centre cluster: menu/view pills and the home button with its light ring
  for (const s of [-1, 1]) {
    const pill = k.capsule(W * 0.011, W * 0.022, k.plastic('#151517', 0.4), [0, 0, 0], [0, 0, Math.PI / 2]);
    const pg = k.group();
    pg.add(pill);
    k.place(body, pg, s * 0.085 * W, (pro ? -0.13 : -0.1) * D, W * 0.004);
    k.part(pg);
  }
  const home = k.group();
  k.place(body, home, 0, (pro ? 0.03 : -0.27) * D, -W * 0.002);
  k.cyl(W * 0.04, W * 0.04, W * 0.006, glow(rc.accent, 0.6), [0, 0, 0], [0, 0, 0], 28, home);
  k.cyl(W * 0.033, W * 0.033, W * 0.01, k.plastic('#151517', 0.3, { clearcoat: 0.6 }), [0, W * 0.003, 0], [0, 0, 0], 28, home);
  const hl = k.flat(W * 0.05, W * 0.05, k.decal(rc.label.slice(0, 1), { fg: ink('#151517', 0.7), w: 64, h: 64 }), home);
  hl.position.y = W * 0.0085;
  // shoulder bumpers and triggers along the back edge
  for (const s of [-1, 1]) {
    const by = base + bodyH * 0.45;
    const bump = k.capsule(H * 0.07, W * 0.14, sec, [s * 0.3 * W, by, -0.43 * D], [0, s * 0.28, Math.PI / 2]);
    bump.scale.set(1, 1, 0.75);
    k.part(bump);
    const trig = k.box(W * 0.13, H * 0.3, D * 0.1, sec, [s * 0.31 * W, base + bodyH * 0.15, -0.47 * D], W * 0.03, [0.7, s * 0.25, 0]);
    k.part(trig);
  }
  // brand under the centre cluster
  const logo = k.flat(W * 0.14, W * 0.035, k.decal(rc.label, { fg: ink(rc.primary, 0.4) }));
  k.place(body, logo, 0, (pro ? 0.13 : 0.12) * D, 0.0003);
}

function retroPad(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const mat = k.plastic(rc.primary, 0.4);
  const outline = k.smooth(
    mirrored([
      [0, 0.22 * D],
      [0.36 * W, 0.24 * D],
      [0.49 * W, 0.12 * D],
      [0.5 * W, -0.14 * D],
      [0.38 * W, -0.25 * D],
      [0, -0.22 * D],
    ]),
    k.hq ? 64 : 36,
  );
  const body = k.shell(outline, { base: H * 0.12, skirt: H * 0.12, n: 4, height: () => H * 0.18 }, mat);
  // inset face plate
  const face = k.box(W * 0.82, H * 0.02, D * 0.34, k.plastic(mixHex(rc.primary, '#000000', 0.25), 0.5), [0, 0, 0], H * 0.01);
  k.place(body, face, 0, 0, -H * 0.004);
  dpad(k, body, -0.3 * W, 0, W * 0.15, '#151517');
  for (const [x, z] of [
    [0.24, 0.05],
    [0.36, -0.05],
  ] as const) {
    const b = k.group();
    k.place(body, b, x * W, z * D, 0);
    k.cyl(W * 0.045, W * 0.045, H * 0.06, k.plastic('#c0262d', 0.3, { clearcoat: 0.6 }), [0, H * 0.02, 0], [0, 0, 0], 24, b);
    k.part(b);
  }
  for (const s of [-1, 1]) {
    const g = k.group();
    k.place(body, g, s * 0.05 * W, 0.04 * D, 0, -0.5);
    k.capsule(W * 0.012, W * 0.04, k.rubber('#3b3c40'), [0, 0, 0], [0, 0, Math.PI / 2], g);
  }
  const logo = k.flat(W * 0.22, W * 0.05, k.decal(rc.label, { fg: ink(rc.primary, 0.4) }));
  k.place(body, logo, 0, -0.1 * D, 0.0004);
}

/** Arcade fight stick: slanted case, ball-top lever and an eight-button layout. */
function fightStick(c: BuildCtx) {
  const { k, rc } = c;
  const W = Math.max(c.W * 2.4, 0.36);
  const D = Math.max(c.D * 2, 0.22);
  const H = Math.max(c.H, 0.06);
  const caseMat = k.plastic(DARK, 0.5);
  k.loft(
    [
      { y: 0, w: W, d: D, r: 0.012 },
      { y: H * 0.85, w: W * 0.99, d: D * 0.97, r: 0.012, z: -D * 0.01 },
    ],
    caseMat,
  );
  // art panel under a clear top
  const top = H * 0.85;
  k.box(W * 0.97, 0.003, D * 0.92, k.plastic(rc.primary, 0.35), [0, top + 0.0015, 0], 0.008);
  k.box(W * 0.97, 0.002, D * 0.92, k.glass('#ffffff', 0.18), [0, top + 0.004, 0], 0.008);
  const y = top + 0.005;
  // lever
  const lever = k.group([-W * 0.3, y, D * 0.05]);
  k.cyl(0.026, 0.026, 0.003, k.plastic('#111', 0.4), [0, 0.0015, 0], [0, 0, 0], 32, lever);
  k.cyl(0.004, 0.004, 0.035, k.metal('#bfc3c9', 0.25), [0, 0.018, 0], [0, 0, 0], 16, lever);
  k.sphere(0.017, k.plastic(rc.accent, 0.2, { clearcoat: 1 }), [0, 0.047, 0], undefined, lever);
  k.part(lever);
  // 8 buttons in two curved rows
  const cols = [rc.accent, rc.accent, '#f2f2f2', '#f2f2f2'];
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 4; i++) {
      const bx = W * (0.0 + i * 0.12);
      const bz = D * (-0.02 + row * 0.22) - (i === 0 ? 0.0 : i === 1 ? D * 0.04 : i === 2 ? D * 0.04 : D * 0.02);
      const g = k.group([bx, y, bz]);
      k.cyl(0.0155, 0.0155, 0.004, k.plastic('#151515', 0.4), [0, 0.002, 0], [0, 0, 0], 28, g);
      k.cyl(0.0125, 0.0125, 0.006, k.plastic(cols[(i + row) % 4], 0.25, { clearcoat: 0.7 }), [0, 0.005, 0], [0, 0, 0], 28, g);
      k.part(g);
    }
  for (let i = 0; i < 3; i++) k.part(k.cyl(0.006, 0.006, 0.004, k.plastic('#2a2a2e', 0.4), [W * (0.1 + i * 0.06), y + 0.002, -D * 0.4], [0, 0, 0], 16));
  k.plane(W * 0.2, W * 0.05, k.decal(rc.label, { fg: '#ffffff' }), [-W * 0.3, y + 0.0002, -D * 0.33], [-Math.PI / 2, 0, 0]);
  k.box(W * 0.2, 0.012, D * 0.012, glow(rc.accent, 0.8), [0, H * 0.4, D / 2 + 0.0005], 0.003);
}

/** Adaptive controller: a flat slab with two large dome buttons and accessory ports. */
function adaptivePad(c: BuildCtx) {
  const { k, rc } = c;
  const W = Math.max(c.W * 1.8, 0.29);
  const D = Math.max(c.D * 1.1, 0.13);
  const H = Math.max(c.H * 0.45, 0.024);
  const mat = k.plastic(luminance(rc.primary) > 0.6 ? rc.primary : '#e9eaec', 0.5);
  const slab = k.box(W, H, D, mat, [0, H / 2, 0], H * 0.45);
  for (const s of [-1, 1]) {
    const g = k.group([s * W * 0.21, H, 0.02 * D]);
    k.cyl(D * 0.36, D * 0.37, H * 0.15, k.plastic('#1a1a1c', 0.5), [0, H * 0.05, 0], [0, 0, 0], 48, g);
    k.sphere(D * 0.34, k.plastic('#141416', 0.35, { clearcoat: 0.4 }), [0, H * 0.12, 0], [1, 0.2, 1], g);
  }
  dpad(k, slab, 0, -0.25 * D, W * 0.08);
  for (const s of [-1, 1]) k.part(k.cyl(W * 0.012, W * 0.012, 0.003, k.plastic('#1a1a1c', 0.4), [s * W * 0.06, H + 0.001, 0.25 * D], [0, 0, 0], 16));
  for (let i = 0; i < 19; i++) k.box(W * 0.022, H * 0.36, 0.002, k.plastic('#151517', 0.7), [-W * 0.42 + i * W * 0.0467, H * 0.5, -D / 2 - 0.0005], 0.001);
  k.plane(W * 0.12, W * 0.03, k.decal(rc.label, { fg: '#555' }), [0, H + 0.0004, 0.4 * D], [-Math.PI / 2, 0, 0]);
}

/* ───────────────────────── consoles ───────────────────────── */

function frontPorts(k: Kit, x: number, y: number, z: number, s: number, parent?: THREE.Object3D, vertical = false): void {
  for (let i = 0; i < 2; i++) {
    const off = i * s * 2.2;
    const px = vertical ? x : x + off;
    const py = vertical ? y - off : y;
    k.box(vertical ? s * 0.45 : s * 1.2, vertical ? s * 1.2 : s * 0.45, 0.002, k.plastic('#050506', 0.8, { wear: 0 }), [px, py, z], 0.0004, [0, 0, 0], parent);
    k.box(vertical ? s * 0.12 : s * 0.85, vertical ? s * 0.85 : s * 0.12, 0.0022, k.plastic('#3a6fd8', 0.5, { wear: 0 }), [px, py, z + 0.0002], 0, [0, 0, 0], parent);
  }
}

export function consoleBox(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const shape = rc.shape;
  const main = k.plastic(rc.primary, 0.32);
  const darkBody = luminance(rc.primary) < 0.25;
  const core = k.plastic(darkBody ? mixHex(rc.primary, '#000000', 0.3) : '#16171a', 0.55);
  const digital = /Digital/i.test(item.name);
  if (shape === 'tower') {
    // stands upright: the long side is the height
    const Tw = H;
    const Th = W;
    const Td = D;
    // dark core with the front intake and the top exhaust
    k.loft(
      [
        { y: Th * 0.03, w: Tw * 0.62, d: Td * 0.94, r: Tw * 0.06 },
        { y: Th, w: Tw * 0.62, d: Td * 0.94, r: Tw * 0.06 },
      ],
      core,
    );
    const topVent = k.plane(Tw * 0.56, Td * 0.86, k.grille('slots', Tw * 0.56, Td * 0.86, 0.0016), [0, Th + 0.0004, 0], [-Math.PI / 2, 0, 0]);
    topVent.renderOrder = 1;
    // sculpted side panels: rounded, taller at the back, with a gap to the core
    for (const s of [-1, 1]) {
      const prof = k.smooth(
        [
          [-Td * 0.5, Th * 0.02],
          [Td * 0.5, Th * 0.02],
          [Td * 0.52, Th * 0.9],
          [Td * 0.3, Th * 1.01],
          [-Td * 0.42, Th * 0.99],
          [-Td * 0.52, Th * 0.85],
        ],
        k.hq ? 64 : 36,
      );
      k.extrude(prof, Tw * 0.12, main, [s * Tw * 0.38, 0, 0], [0, Math.PI / 2, 0], Tw * 0.03);
    }
    // front face of the core: intake slots, disc slot, buttons, ports, light strip
    const fz = Td * 0.47 + 0.0005;
    k.plane(Tw * 0.5, Th * 0.12, k.grille('slots', Tw * 0.5, Th * 0.12, 0.0016), [0, Th * 0.94, fz], [0, 0, 0]);
    if (!digital) {
      k.box(0.0018, Th * 0.42, 0.002, k.plastic('#050506', 0.8, { wear: 0 }), [-Tw * 0.12, Th * 0.55, fz], 0.0006);
      k.part(k.box(Tw * 0.07, Th * 0.04, 0.003, k.plastic('#2a2b2f', 0.4), [Tw * 0.12, Th * 0.72, fz], 0.0012));
    }
    k.part(k.box(Tw * 0.07, Th * 0.04, 0.003, k.plastic('#2a2b2f', 0.4), [Tw * 0.12, Th * 0.62, fz], 0.0012));
    frontPorts(k, Tw * 0.12, Th * 0.3, fz, 0.006, undefined, true);
    k.box(0.0016, Th * 0.25, 0.002, glow(rc.accent === rc.primary ? '#3a8bff' : rc.accent, 1.1), [-Tw * 0.24, Th * 0.62, fz], 0.0005);
    // plinth stand
    k.loft(
      [
        { y: 0, w: Tw * 1.15, d: Td * 0.6, r: Tw * 0.15 },
        { y: Th * 0.03, w: Tw * 1.05, d: Td * 0.55, r: Tw * 0.12 },
      ],
      k.plastic('#101012', 0.5),
    );
    k.plane(Td * 0.32, Td * 0.08, k.decal(rc.label, { fg: ink(rc.primary, 0.35) }), [Tw * 0.38 + Tw * 0.06 + Tw * 0.031, Th * 0.15, Td * 0.15], [0, Math.PI / 2, 0]);
    return;
  }
  // horizontal consoles (slim, hybrid dock, mini, cube)
  const h = shape === 'cube' ? H * 1.6 : shape === 'mini' ? H * 0.7 : H;
  const w = shape === 'mini' ? W * 0.45 : W;
  const d = shape === 'mini' ? D * 0.55 : D;
  const r = Math.min(h, w) * (shape === 'cube' ? 0.1 : 0.16);
  // body in two tones: a lid and a darker base band, split by a seam
  k.loft(
    [
      { y: h * 0.06, w: w * 0.97, d: d * 0.97, r },
      { y: h * 0.38, w, d, r },
      { y: h, w, d, r },
    ],
    main,
  );
  // the parting line between lid and base: a thin dark band following the rounded corners
  k.loft(
    [
      { y: h * 0.372, w: w * 1.003, d: d * 1.003, r },
      { y: h * 0.388, w: w * 1.003, d: d * 1.003, r },
    ],
    core,
    [0, 0, 0],
    [0, 0, 0],
    undefined,
    { top: false, bottom: false },
  );
  k.loft(
    [
      { y: 0, w: w * 0.9, d: d * 0.9, r: r * 0.8 },
      { y: h * 0.06, w: w * 0.97, d: d * 0.97, r },
    ],
    core,
  );
  // vents: perforated top panel (cube vents up through a big round grille)
  if (shape === 'cube') {
    k.cyl(Math.min(w, d) * 0.38, Math.min(w, d) * 0.38, 0.002, core, [0, h + 0.001, 0], [0, 0, 0], k.hq ? 64 : 32);
    const grille = k.plane(Math.min(w, d) * 0.74, Math.min(w, d) * 0.74, k.grille('holes', Math.min(w, d) * 0.74, Math.min(w, d) * 0.74, 0.0035), [0, h + 0.0022, 0], [-Math.PI / 2, 0, 0]);
    grille.renderOrder = 1;
  } else {
    k.box(w * 0.36, 0.0015, d * 0.5, core, [-w * 0.24, h + 0.0005, -d * 0.12], 0.0008);
    k.plane(w * 0.34, d * 0.48, k.grille('slots', w * 0.34, d * 0.48, 0.0018), [-w * 0.24, h + 0.0014, -d * 0.12], [-Math.PI / 2, 0, 0]);
  }
  // front: disc slot (or not), power button with light, two ports
  const fz = d / 2 + 0.0006;
  if (!digital && shape !== 'mini' && shape !== 'hybrid') k.box(w * 0.32, 0.002, 0.002, k.plastic('#050506', 0.8, { wear: 0 }), [-w * 0.1, h * 0.66, fz], 0.0006);
  const pw = k.cyl(h * 0.055, h * 0.055, 0.004, k.plastic(mixHex(rc.primary, '#ffffff', 0.2), 0.3), [w * 0.4, h * 0.66, d / 2 + 0.001], [Math.PI / 2, 0, 0], 24);
  k.part(pw);
  k.cyl(h * 0.07, h * 0.07, 0.002, glow(rc.accent === rc.primary ? '#ffffff' : rc.accent, 0.7), [w * 0.4, h * 0.66, d / 2 + 0.0002], [Math.PI / 2, 0, 0], 24);
  frontPorts(k, w * 0.22, h * 0.22, fz, Math.min(0.006, h * 0.06));
  // rubber feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(h * 0.06, h * 0.06, h * 0.03, k.rubber(), [sx * w * 0.38, h * 0.0, sz * d * 0.36], [0, 0, 0], 16);
  k.plane(w * 0.3, w * 0.075, k.decal(rc.label, { fg: ink(rc.primary, 0.5) }), [w * 0.16, h + 0.0006, d * 0.22], [-Math.PI / 2, 0, 0]);
  if (shape === 'hybrid') {
    // dock with the tablet console standing in it
    const sw = w * 0.8;
    const sh = sw * 0.45;
    k.box(sw, sh, 0.012, k.plastic('#141416', 0.35), [0, h + sh / 2 - h * 0.15, -d * 0.05], 0.004);
    k.plane(sw * 0.92, sh * 0.86, k.screen(c.screenOn ? 'game' : 'off', rc.accent, (sw * 0.92) / (sh * 0.86), c.cracked), [0, h + sh / 2 - h * 0.15, -d * 0.05 + 0.0062]);
  }
}
