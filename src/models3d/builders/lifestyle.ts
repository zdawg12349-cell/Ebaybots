import * as THREE from 'three';
import type { Vec3 } from '../kit';
import { labelTexture, makeCanvas } from '../kit';
import { mixHex, luminance } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/* Sneakers, bags, eyewear, jewelry, bottles, plush, figures, boxed sets, graded cards,
   coins/notes, game cases, books, vinyl, frames, clocks, vases, cookware and small
   appliances. (Garments live in cloth.ts; lamps and pet beds in home.ts.) */

const DARK = '#1c1d21';

export function sneaker(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  // W = width of one shoe ×2 pair? dims are for one shoe box-ish; model a single shoe pointing +z
  const L = D;
  const Wd = Math.min(W, L * 0.4);
  const upper = k.leather(rc.primary, 0.55);
  const accent = k.leather(rc.secondary, 0.5);
  const sole = k.rubber(luminance(rc.primary) > 0.8 ? '#f2efe8' : '#f4f3ef', 0.6);
  const outsole = k.rubber(mixHex(rc.accent, '#222222', 0.4), 0.9);
  // sole: extruded footprint
  const foot = k.smooth([
    [0, -L * 0.5],
    [Wd * 0.42, -L * 0.42],
    [Wd * 0.48, -L * 0.1],
    [Wd * 0.5, L * 0.22],
    [Wd * 0.36, L * 0.46],
    [0, L * 0.5],
    [-Wd * 0.34, L * 0.44],
    [-Wd * 0.44, L * 0.15],
    [-Wd * 0.4, -L * 0.15],
    [-Wd * 0.38, -L * 0.42],
  ]);
  k.extrude(foot, H * 0.12, sole, [0, H * 0.07, 0], [Math.PI / 2, 0, 0], 0.004);
  k.extrude(foot, H * 0.025, outsole, [0, H * 0.012, 0], [Math.PI / 2, 0, 0], 0.002);
  // upper: lofted shape via scaled spheres/capsules
  k.sphere(0.5, upper, [0, H * 0.32, -L * 0.18], [Wd * 0.92, H * 0.55, L * 0.52]);
  k.sphere(0.5, upper, [0, H * 0.24, L * 0.18], [Wd * 0.9, H * 0.34, L * 0.6]);
  k.sphere(0.5, accent, [0, H * 0.2, L * 0.36], [Wd * 0.86, H * 0.2, L * 0.26]); // toe cap
  k.sphere(0.5, accent, [0, H * 0.36, -L * 0.36], [Wd * 0.8, H * 0.42, L * 0.24]); // heel counter
  // collar
  k.torus(Wd * 0.3, 0.008, k.leather(mixHex(rc.primary, '#000000', 0.3), 0.7), [0, H * 0.58, -L * 0.18], [Math.PI / 2 - 0.2, 0, 0]);
  // side swoosh-like original stripe (BotBay brands: a double chevron)
  for (const s of [-1, 1]) {
    const pts: Vec3[] = [
      [s * Wd * 0.47, H * 0.18, L * 0.18],
      [s * Wd * 0.48, H * 0.3, -L * 0.05],
      [s * Wd * 0.45, H * 0.42, -L * 0.28],
    ];
    k.tube(pts, 0.006, k.leather(rc.accent, 0.45));
    // stitching
    const st: Vec3[] = pts.map(([x, y, z]) => [x * 1.012, y + 0.008, z] as Vec3);
    k.tube(st, 0.0008, k.fabric('#f6f2e8', 'canvas'));
  }
  // tongue + laces
  k.box(Wd * 0.4, H * 0.1, L * 0.3, k.fabric(rc.primary, 'mesh'), [0, H * 0.56, -L * 0.02], 0.01, [0.5, 0, 0]);
  const laceMat = k.fabric(luminance(rc.primary) > 0.6 ? '#ffffff' : '#ececec', 'canvas');
  for (let i = 0; i < 6; i++) {
    const z = L * (0.12 - i * 0.055);
    const y = H * (0.42 + i * 0.03);
    k.part(k.capsule(0.0025, Wd * 0.36, laceMat, [0, y, z], [0, 0, Math.PI / 2]));
    for (const s of [-1, 1]) k.torus(0.003, 0.0012, k.metal('#c0c3c8', 0.3), [s * Wd * 0.2, y - 0.003, z], [0, Math.PI / 2, 0]);
  }
  // heel tab logo
  k.plane(Wd * 0.4, Wd * 0.12, k.decal(rc.label, { fg: luminance(rc.secondary) > 0.5 ? '#111' : '#fff' }), [0, H * 0.45, -L * 0.49], [0, Math.PI, 0]);
}

export function bag(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  if (rc.shape === 'backpack') {
    const mat = k.fabric(rc.primary, 'canvas');
    k.box(W, H * 0.92, D * 0.6, mat, [0, H * 0.46, -D * 0.1], Math.min(W, D) * 0.25);
    k.box(W * 0.8, H * 0.4, D * 0.35, k.fabric(rc.secondary, 'canvas'), [0, H * 0.28, D * 0.25], 0.04);
    k.box(W * 0.6, 0.004, 0.004, k.metal('#b9bcc2', 0.3), [0, H * 0.48, D * 0.43], 0.001);
    k.part(k.box(0.012, 0.03, 0.004, k.metal('#b9bcc2', 0.3), [W * 0.3, H * 0.46, D * 0.43], 0.002));
    k.torus(W * 0.12, 0.006, k.fabric(rc.secondary, 'canvas'), [0, H * 0.95, -D * 0.1], [0, 0, 0], Math.PI);
    for (const s of [-1, 1])
      k.tube(
        [
          [s * W * 0.25, H * 0.85, -D * 0.42],
          [s * W * 0.32, H * 0.5, -D * 0.5],
          [s * W * 0.3, H * 0.12, -D * 0.42],
        ],
        0.012,
        k.fabric(DARK, 'canvas'),
      );
    k.plane(W * 0.3, W * 0.1, k.printed(rc.label, { bg: '#1c1c1c', fg: '#ffffff', w: 256, h: 96 }), [0, H * 0.32, D * 0.426]);
    return;
  }
  const mat = k.leather(rc.primary, 0.48);
  const out = k.smooth(
    [
      [-W * 0.5, 0],
      [W * 0.5, 0],
      [W * 0.46, H * 0.62],
      [W * 0.38, H * 0.7],
      [-W * 0.38, H * 0.7],
      [-W * 0.46, H * 0.62],
    ],
    48,
  );
  k.extrude(out, D * 0.8, mat, [0, 0.004, 0], [0, 0, 0], 0.01);
  k.box(W * 0.9, H * 0.22, 0.006, k.leather(rc.secondary, 0.45), [0, H * 0.55, D * 0.42], 0.004, [-0.1, 0, 0]);
  k.box(W * 0.12, H * 0.06, 0.008, k.metal('#d1b26a', 0.22), [0, H * 0.48, D * 0.45], 0.002);
  const hpts: Vec3[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (i / 12);
    hpts.push([-Math.cos(a) * W * 0.28, H * 0.7 + Math.sin(a) * H * 0.38, 0]);
  }
  k.tube(hpts, 0.007, k.leather(mixHex(rc.primary, '#000000', 0.2), 0.5));
  for (const s of [-1, 1]) k.torus(0.008, 0.002, k.metal('#d1b26a', 0.22), [s * W * 0.28, H * 0.71, 0], [0, Math.PI / 2, 0]);
  // stitching lines
  k.tube(
    [
      [-W * 0.47, H * 0.04, D * 0.41],
      [0, H * 0.04, D * 0.415],
      [W * 0.47, H * 0.04, D * 0.41],
    ],
    0.0007,
    k.fabric('#efe6d2', 'canvas'),
  );
  k.plane(W * 0.22, W * 0.05, k.decal(rc.label, { fg: '#d1b26a' }), [0, H * 0.3, D * 0.41]);
}

export function sunglasses(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const frame = rc.shape === 'aviator' ? k.metal('#d0b06a', 0.2) : k.plastic(rc.primary, 0.25, { clearcoat: 0.8 });
  const lensMat = k.glass(mixHex(rc.accent, '#101010', 0.6), 0.85, 0.02);
  const g = k.group([0, H * 0.6, D * 0.45]);
  for (const s of [-1, 1]) {
    const cx = s * W * 0.24;
    if (rc.shape === 'round') {
      k.torus(W * 0.2, 0.0025, frame, [cx, 0, 0], [0, 0, 0], Math.PI * 2, g);
      k.cyl(W * 0.2, W * 0.2, 0.0015, lensMat, [cx, 0, 0], [Math.PI / 2, 0, 0], 40, g);
    } else {
      const ow = W * 0.21;
      const oh = H * (rc.shape === 'aviator' ? 0.8 : 0.62);
      const shape =
        rc.shape === 'aviator'
          ? k.smooth(
              [
                [-ow, oh * 0.4],
                [ow, oh * 0.45],
                [ow * 0.9, -oh * 0.2],
                [ow * 0.2, -oh * 0.6],
                [-ow * 0.6, -oh * 0.45],
                [-ow, -oh * 0.05],
              ],
              40,
            )
          : rc.shape === 'cateye'
            ? k.smooth(
                [
                  [-ow, oh * 0.2],
                  [-ow * 0.2, oh * 0.35],
                  [ow * 1.1, oh * 0.6],
                  [ow, -oh * 0.3],
                  [-ow * 0.8, -oh * 0.5],
                ],
                40,
              )
            : ([
                [-ow, oh / 2],
                [ow, oh / 2],
                [ow, -oh / 2],
                [-ow, -oh / 2],
              ] as [number, number][]);
      const sh = shape.map(([x, y]) => [x * (s > 0 ? 1 : -1) + cx, y] as [number, number]);
      k.extrude(sh, 0.0015, lensMat, [0, 0, 0], [0, 0, 0], 0, g);
      const ring = sh.map(([x, y]) => [x, y, 0] as Vec3);
      k.tube(ring, rc.shape === 'aviator' ? 0.0015 : 0.003, frame, true, g);
    }
    // temples
    k.box(0.003, 0.004, D * 0.95, frame, [s * W * 0.47, H * 0.08, -D * 0.47], 0.001, [0, 0, 0], g);
  }
  k.box(W * 0.1, 0.003, 0.003, frame, [0, H * 0.1, 0], 0.001, [0, 0, 0], g);
  k.plane(W * 0.12, W * 0.025, k.decal(rc.label, { fg: '#eeeeee' }), [W * 0.475, H * 0.08, -D * 0.2], [0, Math.PI / 2, 0], g);
}

export function ring(c: BuildCtx) {
  const { k, rc, W } = c;
  const R = W * 0.36;
  const metalHex = rc.primary.match(/^#(d|c|e|f)/i) ? rc.primary : '#d7b45a';
  const band = k.metal(metalHex, 0.15, { wear: 0.6 });
  const g = k.group([0, R + 0.0025, 0], [0, 0, 0]);
  k.torus(R, rc.shape === 'band' ? 0.0022 : 0.0014, band, [0, 0, 0], [0, 0, 0], Math.PI * 2, g);
  if (rc.shape === 'solitaire') {
    k.cyl(0.0014, 0.001, 0.003, band, [0, R + 0.0018, 0], [0, 0, 0], 12, g);
    const gem = new THREE.MeshPhysicalMaterial({ color: rc.accent === '#ffffff' ? '#f4fbff' : rc.accent, roughness: 0, metalness: 0, transmission: 0.9, thickness: 0.003, ior: 2.4, clearcoat: 1 });
    k.add(new THREE.OctahedronGeometry(0.0032, 0), gem, [0, R + 0.0045, 0], [0, 0.4, 0], g, [1, 0.8, 1]);
  } else if (rc.shape === 'signet') {
    k.cyl(0.004, 0.0035, 0.0025, band, [0, R + 0.0008, 0], [0, 0, 0], 32, g);
    k.plane(0.006, 0.006, k.decal(rc.label.slice(0, 1), { fg: '#7d5d20', w: 128, h: 128 }), [0, R + 0.0021, 0], [-Math.PI / 2, 0, 0], g);
  }
}

export function necklace(c: BuildCtx) {
  const { k, rc, W, H } = c;
  const metal = k.metal(rc.primary.match(/^#(d|c|e|f)/i) ? rc.primary : '#d7b45a', 0.18, { wear: 0.6 });
  const pts: Vec3[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.sin(a) * W * 0.45, 0.002, -Math.cos(a) * H * 0.45 + H * 0.05]);
  }
  if (rc.shape === 'pearls') {
    const pearl = new THREE.MeshPhysicalMaterial({ color: '#f6efe2', roughness: 0.18, metalness: 0, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color('#ffe9f3') });
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      k.sphere(0.0034, pearl, [Math.sin(a) * W * 0.45, 0.0035, -Math.cos(a) * H * 0.45 + H * 0.05]);
    }
    return;
  }
  if (rc.shape === 'chain') {
    // interlocking curb links, alternately turned, laid flat along the loop
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(...p)),
      true,
    );
    const len = curve.getLength();
    const linkL = 0.0062;
    const n2 = Math.max(24, Math.round(len / (linkL * 0.62)));
    const geo = new THREE.TorusGeometry(linkL * 0.42, linkL * 0.14, 8, k.hq ? 16 : 10);
    geo.scale(1.25, 1, 0.55);
    const links = new THREE.InstancedMesh(geo, metal, n2);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n2; i++) {
      const t = i / n2;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      // link's long axis (x) along the tangent; alternate links stand at an angle
      const basis = new THREE.Matrix4().makeBasis(tan, up, new THREE.Vector3().crossVectors(tan, up).normalize());
      q.setFromRotationMatrix(basis);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), i % 2 ? Math.PI / 2 - 0.35 : 0.35));
      m4.compose(new THREE.Vector3(p.x, p.y + linkL * 0.25, p.z), q, new THREE.Vector3(1, 1, 1));
      links.setMatrixAt(i, m4);
    }
    links.castShadow = true;
    links.receiveShadow = true;
    k.root.add(links);
    // box clasp
    k.box(0.012, 0.004, 0.005, metal, [0, linkL * 0.25, -H * 0.4], 0.001);
    return;
  }
  k.tube(pts, 0.0009, metal, true);
  if (rc.shape === 'pendant') {
    k.torus(0.003, 0.0008, metal, [0, 0.002, H * 0.5 + 0.003], [Math.PI / 2, 0, 0]);
    k.add(
      new THREE.OctahedronGeometry(0.007, 0),
      new THREE.MeshPhysicalMaterial({ color: rc.accent, roughness: 0.02, transmission: 0.7, thickness: 0.004, ior: 1.8 }),
      [0, 0.004, H * 0.5 + 0.012],
      [Math.PI / 2, 0, 0],
      k.root,
      [0.7, 1, 0.4],
    );
  }
}

export function bottle(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  if (shape === 'perfume') {
    const glass = new THREE.MeshPhysicalMaterial({ color: mixHex(rc.primary, '#ffffff', 0.4), roughness: 0.02, metalness: 0, transmission: 0.85, thickness: 0.02, ior: 1.5, clearcoat: 1 });
    k.box(W, H * 0.72, D, glass, [0, H * 0.36, 0], Math.min(W, D) * 0.12);
    k.box(W * 0.86, H * 0.55, D * 0.8, new THREE.MeshPhysicalMaterial({ color: rc.primary, roughness: 0.1, transmission: 0.4, thickness: 0.02 }), [0, H * 0.31, 0], Math.min(W, D) * 0.08);
    k.cyl(W * 0.12, W * 0.12, H * 0.06, k.metal('#d4b46a', 0.2), [0, H * 0.75, 0]);
    k.box(W * 0.55, H * 0.2, D * 0.6, k.plastic(rc.secondary, 0.25, { clearcoat: 1 }), [0, H * 0.88, 0], 0.006);
    k.plane(W * 0.6, H * 0.12, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#2a2a2a' : '#f2f2f2', italic: true, weight: 600 }), [0, H * 0.36, D / 2 + 0.0008]);
    return;
  }
  if (shape === 'jar' || shape === 'tub') {
    const R = W / 2;
    k.cyl(R, R, H * 0.78, k.plastic(rc.primary, 0.3, { clearcoat: 0.6 }), [0, H * 0.39, 0], [0, 0, 0], 48);
    k.cyl(R * 1.02, R * 1.02, H * 0.22, k.plastic(rc.secondary, 0.35), [0, H * 0.89, 0], [0, 0, 0], 48);
    const lab = k.printed(rc.label, { bg: mixHex(rc.primary, '#ffffff', 0.7), fg: '#2a2a2a', w: 512, h: 160, sub: shape === 'tub' ? 'PROTEIN · 30 SERVINGS' : 'Daily Renewal Cream' });
    k.cyl(R * 1.004, R * 1.004, H * 0.42, lab, [0, H * 0.4, 0], [0, 0, 0], 48, undefined, true);
    return;
  }
  if (shape === 'dropper') {
    const R = W * 0.4;
    k.cyl(R, R, H * 0.62, new THREE.MeshPhysicalMaterial({ color: '#b9772e', roughness: 0.05, transmission: 0.6, thickness: 0.01 }), [0, H * 0.31, 0]);
    k.cyl(R * 0.6, R * 0.7, H * 0.12, k.metal('#d4b46a', 0.25), [0, H * 0.68, 0]);
    k.sphere(R * 0.55, k.rubber('#222222', 0.6), [0, H * 0.84, 0], [1, 1.4, 1]);
    k.cyl(R * 1.003, R * 1.003, H * 0.3, k.printed(rc.label, { bg: '#f7f2ea', fg: '#333', w: 512, h: 160, sub: 'SERUM' }), [0, H * 0.3, 0], [0, 0, 0], 32, undefined, true);
    return;
  }
  // pills / tube
  if (shape === 'pills') {
    const R = W / 2;
    k.lathe(
      [
        [0, 0],
        [R, 0],
        [R, H * 0.68],
        [R * 0.75, H * 0.76],
        [R * 0.75, H * 0.8],
        [0, H * 0.8],
      ],
      k.plastic(rc.primary, 0.3),
    );
    k.cyl(R * 0.8, R * 0.8, H * 0.2, k.plastic('#f2f2f2', 0.4), [0, H * 0.88, 0]);
    k.cyl(R * 1.004, R * 1.004, H * 0.45, k.printed(rc.label, { bg: '#ffffff', fg: '#1b5e3b', w: 512, h: 160, sub: '120 CAPSULES' }), [0, H * 0.36, 0], [0, 0, 0], 40, undefined, true);
    return;
  }
  const g = k.group([0, W * 0.4, 0], [Math.PI / 2, 0, 0]);
  k.cyl(W * 0.4, W * 0.35, H * 0.8, k.plastic(rc.primary, 0.3), [0, 0, 0], [0, 0, 0], 32, g);
  k.cyl(W * 0.22, W * 0.22, H * 0.15, k.plastic(rc.secondary, 0.4), [0, H * 0.47, 0], [0, 0, 0], 24, g);
  k.plane(W * 0.6, H * 0.4, k.decal(rc.label, { fg: '#333' }), [0, W * 0.8 + 0.001, 0], [-Math.PI / 2, 0, -Math.PI / 2]);
}

export function plush(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const fur = k.fabric(rc.primary, 'fleece');
  const belly = k.fabric(mixHex(rc.primary, '#ffffff', 0.55), 'fleece');
  if (rc.shape === 'pettoy') {
    // rope bone / ball
    k.capsule(H * 0.25, W * 0.6, fur, [0, H * 0.3, 0], [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) for (const z of [-1, 1]) k.sphere(H * 0.28, fur, [s * W * 0.42, H * 0.3, z * H * 0.18]);
    return;
  }
  const s = Math.min(W, H, D);
  k.sphere(0.5, fur, [0, H * 0.28, 0], [W * 0.75, H * 0.5, D * 0.7]);
  k.sphere(0.5, belly, [0, H * 0.26, D * 0.22], [W * 0.5, H * 0.36, D * 0.3]);
  k.sphere(0.5, fur, [0, H * 0.72, 0], [W * 0.66, H * 0.42, D * 0.62]);
  k.sphere(0.5, belly, [0, H * 0.66, D * 0.26], [W * 0.3, H * 0.18, D * 0.18]);
  for (const sx of [-1, 1]) {
    k.sphere(0.5, fur, [sx * W * 0.24, H * 0.92, 0], [W * 0.2, H * 0.2, D * 0.12]);
    k.sphere(0.5, belly, [sx * W * 0.24, H * 0.92, D * 0.03], [W * 0.11, H * 0.12, D * 0.06]);
    k.sphere(0.5, fur, [sx * W * 0.34, H * 0.36, D * 0.08], [W * 0.2, H * 0.18, D * 0.2]);
    k.sphere(0.5, fur, [sx * W * 0.2, H * 0.08, D * 0.2], [W * 0.22, H * 0.14, D * 0.28]);
    k.sphere(s * 0.045, k.plastic('#121212', 0.1, { clearcoat: 1 }), [sx * W * 0.12, H * 0.76, D * 0.3]);
  }
  k.sphere(s * 0.04, k.plastic('#3a2a22', 0.3), [0, H * 0.68, D * 0.36], [1.3, 1, 1]);
  k.part(k.box(W * 0.12, H * 0.06, 0.002, k.printed(rc.label, { bg: '#ffffff', fg: '#c0262d', w: 256, h: 128 }), [W * 0.3, H * 0.15, D * 0.25], 0.001, [0, 0.5, 0.2]));
}

export function figure(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const skin = k.plastic(shape === 'robot' ? '#c9ccd1' : '#e9c4a0', 0.5);
  const suit = k.plastic(rc.primary, 0.45);
  const sec = k.plastic(rc.secondary, 0.45);
  if (shape === 'chibi') {
    k.cyl(W * 0.42, W * 0.46, H * 0.06, k.plastic('#1b1b1e', 0.4), [0, H * 0.03, 0], [0, 0, 0], 40);
    k.box(W * 0.4, H * 0.32, D * 0.32, suit, [0, H * 0.24, 0], 0.012);
    k.box(W * 0.78, H * 0.52, D * 0.7, skin, [0, H * 0.66, 0], W * 0.18);
    k.box(W * 0.8, H * 0.18, D * 0.72, sec, [0, H * 0.88, -0.004], W * 0.1);
    for (const s of [-1, 1]) {
      k.cyl(W * 0.06, W * 0.06, 0.004, k.plastic('#111111', 0.1, { clearcoat: 1 }), [s * W * 0.17, H * 0.64, D * 0.35], [Math.PI / 2, 0, 0], 24);
      k.capsule(W * 0.07, H * 0.12, suit, [s * W * 0.26, H * 0.26, 0], [0, 0, s * 0.3]);
    }
    return;
  }
  if (shape === 'robot') {
    const metal = k.metal(rc.primary === '#111111' ? '#8f949c' : rc.primary, 0.35);
    k.box(W * 0.55, H * 0.32, D * 0.55, metal, [0, H * 0.5, 0], 0.01);
    k.box(W * 0.42, H * 0.22, D * 0.45, metal, [0, H * 0.8, 0], 0.012);
    k.box(W * 0.3, H * 0.06, 0.004, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 1 }), [0, H * 0.82, D * 0.226], 0.002);
    k.cyl(0.002, 0.002, H * 0.08, metal, [0, H * 0.95, 0]);
    k.sphere(0.006, new THREE.MeshStandardMaterial({ color: '#ff3b3b', emissive: '#ff3b3b', emissiveIntensity: 1 }), [0, H * 0.99, 0]);
    for (const s of [-1, 1]) {
      k.part(k.box(W * 0.14, H * 0.32, D * 0.2, sec, [s * W * 0.37, H * 0.48, 0], 0.008));
      k.box(W * 0.17, H * 0.34, D * 0.24, sec, [s * W * 0.15, H * 0.17, 0], 0.008);
    }
    k.plane(W * 0.24, W * 0.06, k.decal(rc.label, { fg: '#1a1a1a' }), [0, H * 0.55, D * 0.276]);
    return;
  }
  // action figure: articulated humanoid on a stand
  k.cyl(W * 0.6, W * 0.65, H * 0.03, k.plastic('#16171a', 0.4), [0, H * 0.015, 0], [0, 0, 0], 40);
  for (const s of [-1, 1]) {
    k.capsule(W * 0.11, H * 0.26, suit, [s * W * 0.14, H * 0.2, 0], [0, 0, s * 0.04]);
    k.box(W * 0.2, H * 0.05, D * 0.4, sec, [s * W * 0.15, H * 0.05, D * 0.05], 0.004);
    const arm = k.part(k.group([s * W * 0.36, H * 0.66, 0], [0, 0, s * 0.18]));
    k.capsule(W * 0.08, H * 0.2, suit, [0, -H * 0.12, 0], [0, 0, 0], arm);
    k.sphere(W * 0.09, skin, [0, -H * 0.27, 0], undefined, arm);
  }
  k.box(W * 0.56, H * 0.3, D * 0.42, suit, [0, H * 0.56, 0], 0.012);
  k.box(W * 0.58, H * 0.06, D * 0.44, sec, [0, H * 0.42, 0], 0.006);
  k.plane(W * 0.24, W * 0.24, k.decal(rc.label.slice(0, 1), { fg: rc.accent, w: 128, h: 128 }), [0, H * 0.58, D * 0.212]);
  k.sphere(W * 0.18, skin, [0, H * 0.82, 0], [1, 1.15, 1]);
  k.sphere(W * 0.19, sec, [0, H * 0.86, -0.003], [1, 0.8, 1]);
  k.plane(W * 0.2, W * 0.06, k.decal('• •', { fg: '#111', w: 256, h: 64 }), [0, H * 0.82, W * 0.18 + 0.0005]);
}

/** Boxed products: booster boxes, building sets, board games. */
export function setbox(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const art = boxArt(rc.label, item.model, rc.primary, rc.accent, rc.shape, c.r.int(0, 999));
  const mat = k.textured(art, 0.45);
  const side = k.plastic(rc.primary, 0.5);
  const mats = [side, side, mat, side, mat, side];
  const geo = new THREE.BoxGeometry(W, H, D);
  const m = new THREE.Mesh(geo, mats);
  if (rc.shape === 'booster' || rc.shape === 'bricks') {
    // front faces +z is art; boxes stand upright
    const m2 = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [side, side, side, side, mat, side]);
    m2.position.set(0, H / 2, 0);
    m2.castShadow = m2.receiveShadow = true;
    k.root.add(m2);
    k.plane(W * 0.98, D * 0.98, k.textured(art, 0.45), [0, H + 0.0004, 0], [-Math.PI / 2, 0, 0]);
    return;
  }
  m.position.set(0, H / 2, 0);
  m.castShadow = m.receiveShadow = true;
  k.root.add(m);
}

function boxArt(brand: string, title: string, hex: string, accent: string, kind: string, seed: number): THREE.Texture {
  const [cv, g] = makeCanvas(512);
  const grd = g.createLinearGradient(0, 0, 512, 512);
  grd.addColorStop(0, hex);
  grd.addColorStop(1, mixHex(accent, '#101020', 0.3));
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `hsla(${(seed * 37 + i * 40) % 360},80%,60%,0.35)`;
    g.beginPath();
    g.arc(80 + ((seed * (i + 3)) % 360), 120 + ((seed * (i + 7)) % 300), 30 + ((seed + i * 13) % 70), 0, Math.PI * 2);
    g.fill();
  }
  if (kind === 'bricks') {
    for (let i = 0; i < 12; i++) {
      g.fillStyle = ['#e3342f', '#f6993f', '#ffed4a', '#38c172', '#3490dc', '#9561e2'][i % 6];
      const x = 120 + (i % 4) * 70;
      const y = 200 + Math.floor(i / 4) * 50;
      g.fillRect(x, y, 64, 44);
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillRect(x + 8, y - 8, 16, 10);
      g.fillRect(x + 38, y - 8, 16, 10);
    }
  }
  g.fillStyle = '#ffffff';
  g.font = '900 54px Inter, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText(brand.toUpperCase(), 256, 80);
  g.font = '700 30px Inter, Arial, sans-serif';
  const t = title.length > 26 ? title.slice(0, 25) + '…' : title;
  g.fillText(t, 256, 440);
  g.font = '600 18px Inter, Arial, sans-serif';
  g.fillText(kind === 'booster' ? '36 BOOSTER PACKS' : kind === 'boardgame' ? '2–6 PLAYERS · AGES 10+' : 'BUILDING SET · AGES 9+', 256, 478);
  const tx = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

export function cardslab(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const slab = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.04 + c.k.wear * 0.4,
    metalness: 0,
    transmission: 0.92,
    thickness: 0.005,
    ior: 1.49,
    clearcoat: 1,
    clearcoatRoughness: 0.05 + c.k.wear * 0.5,
  });
  const g = k.group([0, H / 2, 0]);
  k.box(W, H, D, slab, [0, 0, 0], 0.003, [0, 0, 0], g);
  // grade label
  const grade = item.variant.find((v) => v[0] === 'Grade')?.[1] ?? 'PGS 9 Mint';
  k.plane(W * 0.9, H * 0.18, k.printed(`${rc.label} · ${grade}`, { bg: '#e7313a', fg: '#ffffff', w: 512, h: 112, sub: item.model.slice(0, 32) }), [0, H * 0.38, D / 2 - 0.0012], [0, 0, 0], g);
  // the card itself
  const cw = W * 0.78;
  const ch = H * 0.66;
  const cardTex = cardArt(item.model, rc.primary, rc.accent, rc.seed);
  k.plane(cw, ch, new THREE.MeshPhysicalMaterial({ map: cardTex, roughness: 0.3, metalness: 0.1, clearcoat: 0.6, iridescence: 0.4 }), [0, -H * 0.1, 0.0005], [0, 0, 0], g);
  k.plane(cw, ch, k.plastic('#1d3c8c', 0.5), [0, -H * 0.1, -0.0005], [0, Math.PI, 0], g);
}

function cardArt(name: string, hex: string, accent: string, seed: number): THREE.Texture {
  const [cv, g] = makeCanvas(360, 512);
  g.fillStyle = '#f2c94c';
  g.fillRect(0, 0, 360, 512);
  g.fillStyle = mixHex(hex, '#ffffff', 0.2);
  g.fillRect(14, 14, 332, 484);
  const grd = g.createLinearGradient(0, 60, 360, 300);
  grd.addColorStop(0, accent);
  grd.addColorStop(1, mixHex(hex, '#000000', 0.3));
  g.fillStyle = grd;
  g.fillRect(28, 64, 304, 220);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.ellipse(180, 180, 70 + (seed % 30), 60, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = mixHex(hex, '#000000', 0.5);
  g.beginPath();
  g.arc(160, 165, 10, 0, Math.PI * 2);
  g.arc(200, 165, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111';
  g.font = '800 24px Inter, Arial, sans-serif';
  g.fillText(name.slice(0, 22), 30, 50);
  g.font = '500 15px Inter, Arial, sans-serif';
  for (let i = 0; i < 6; i++) g.fillRect(34, 310 + i * 26, 260 - (i % 3) * 40, 6);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function coin(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  if (rc.shape === 'banknote') {
    const [cv, g] = makeCanvas(512, 220);
    g.fillStyle = '#d8e4c9';
    g.fillRect(0, 0, 512, 220);
    g.strokeStyle = '#3d5a3a';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 492, 200);
    g.fillStyle = '#3d5a3a';
    g.font = '900 54px Georgia, serif';
    g.fillText(item.model.match(/\$?\d+/)?.[0] ?? '$1', 30, 80);
    g.beginPath();
    g.ellipse(256, 110, 60, 75, 0, 0, Math.PI * 2);
    g.globalAlpha = 0.35;
    g.fill();
    g.globalAlpha = 1;
    g.font = '700 22px Georgia, serif';
    g.fillText('FEDERAL BOT RESERVE NOTE', 120, 196);
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    const note = k.textured(t, 0.85);
    const geo = new THREE.PlaneGeometry(W, H, 12, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / W) * Math.PI * 2) * 0.002 * (0.3 + c.k.wear));
    geo.computeVertexNormals();
    const m = k.add(geo, note, [0, 0.003, 0], [-Math.PI / 2, 0, 0]);
    (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    return;
  }
  const gold = /gold/i.test(item.name) || /gold/i.test(rc.primary);
  const metalHex = gold ? '#e2b84a' : /copper|bronze|cent/i.test(item.name) ? '#b8733a' : '#c9ccd1';
  if (rc.shape === 'bar') {
    k.box(W, D * 2.5, H, k.metal(metalHex, 0.2), [0, D * 1.25, 0], 0.001);
    k.plane(W * 0.8, H * 0.25, k.decal(rc.label.toUpperCase(), { fg: mixHex(metalHex, '#000000', 0.45) }), [0, D * 2.5 + 0.0002, -H * 0.2], [-Math.PI / 2, 0, 0]);
    k.plane(W * 0.8, H * 0.18, k.decal('FINE 999.9', { fg: mixHex(metalHex, '#000000', 0.45) }), [0, D * 2.5 + 0.0002, H * 0.2], [-Math.PI / 2, 0, 0]);
    return;
  }
  const R = W / 2;
  const th = Math.max(0.002, D);
  const coinMat = k.metal(metalHex, 0.25);
  k.cyl(R, R, th, coinMat, [0, th / 2, 0], [0, 0, 0], 64);
  k.torus(R * 0.96, th * 0.18, coinMat, [0, th, 0], [Math.PI / 2, 0, 0]);
  const face = coinFace(item.model, metalHex, item.year);
  k.cyl(R * 0.94, R * 0.94, 0.0002, new THREE.MeshStandardMaterial({ map: face, metalness: 1, roughness: 0.3, bumpMap: face, bumpScale: 1.5 }), [0, th + 0.0001, 0], [0, 0, 0], 64);
  // reeded edge
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    k.box(0.0003, th * 0.9, 0.0006, coinMat, [Math.cos(a) * R, th / 2, Math.sin(a) * R], 0, [0, -a, 0]);
  }
}

function coinFace(name: string, hex: string, year: number): THREE.Texture {
  const [cv, g] = makeCanvas(256);
  g.fillStyle = hex;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = mixHex(hex, '#000000', 0.25);
  g.beginPath();
  g.ellipse(128, 120, 50, 64, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = mixHex(hex, '#ffffff', 0.25);
  g.beginPath();
  g.ellipse(120, 110, 40, 52, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = mixHex(hex, '#000000', 0.45);
  g.font = '700 20px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('LIBERTY', 128, 36);
  g.fillText(String(year), 128, 230);
  g.font = '600 12px Georgia, serif';
  g.fillText(name.slice(0, 18).toUpperCase(), 128, 204);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function gamecase(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  if (rc.shape === 'cartridge') {
    const shell = k.plastic(rc.primary === '#111111' ? '#8d8f94' : rc.primary, 0.5);
    k.box(W, H, D, shell, [0, H / 2, 0], 0.003);
    for (let i = 0; i < 5; i++) k.box(W * 0.9, 0.0015, 0.001, k.plastic(mixHex(rc.primary, '#000000', 0.2)), [0, H * 0.9 - i * 0.003, D / 2 + 0.0004], 0.0003);
    k.plane(W * 0.8, H * 0.55, k.textured(gameArt(item.model, rc.accent, rc.seed), 0.5), [0, H * 0.42, D / 2 + 0.0006]);
    k.box(W * 0.7, 0.003, D * 0.5, k.metal('#d4a640', 0.3), [0, 0.0005, 0], 0.0005);
    return;
  }
  // DVD-style case lying standing up
  k.box(W, H, D, k.plastic('#1a3d8f', 0.35), [0, H / 2, 0], 0.002);
  k.plane(W * 0.97, H * 0.97, k.textured(gameArt(item.model, rc.accent, rc.seed), 0.4), [0, H / 2, D / 2 + 0.0005]);
}

function gameArt(title: string, accent: string, seed: number): THREE.Texture {
  const [cv, g] = makeCanvas(360, 480);
  const grd = g.createLinearGradient(0, 0, 0, 480);
  grd.addColorStop(0, mixHex(accent, '#000000', 0.2));
  grd.addColorStop(1, '#0d0f1a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 360, 480);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(255,255,255,${(i % 7) / 20})`;
    g.fillRect((seed * (i + 1) * 37) % 360, (seed * (i + 3) * 17) % 300, 2, 2);
  }
  g.fillStyle = mixHex(accent, '#ffffff', 0.3);
  g.beginPath();
  g.moveTo(180, 120);
  g.lineTo(260, 330);
  g.lineTo(100, 330);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = '900 34px Inter, Arial, sans-serif';
  g.textAlign = 'center';
  const words = title.split(' ');
  const l1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
  const l2 = words.slice(Math.ceil(words.length / 2)).join(' ');
  g.fillText(l1.slice(0, 18), 180, 395);
  g.fillText(l2.slice(0, 18), 180, 435);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 360, 34);
  g.fillStyle = '#ffffff';
  g.font = '700 16px Inter, Arial, sans-serif';
  g.fillText('BOTBAY GAMES', 180, 23);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function book(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const leather = rc.shape === 'leather';
  const coverMat = leather ? k.leather(rc.primary, 0.6) : k.textured(bookCover(item.model, rc.label, rc.primary, rc.accent), 0.55);
  const pages = k.plastic('#efe6cf', 0.9, { wear: 1.4 });
  const T = D;
  k.box(W * 0.97, H * 0.98, T * 0.86, pages, [0.002, H / 2, 0], 0.001);
  k.box(W, H, T * 0.08, coverMat, [0, H / 2, T / 2 - T * 0.04], 0.001);
  k.box(W, H, T * 0.08, leather ? coverMat : k.plastic(rc.primary, 0.6), [0, H / 2, -T / 2 + T * 0.04], 0.001);
  k.box(T * 0.12, H, T, leather ? coverMat : k.plastic(rc.primary, 0.6), [-W / 2, H / 2, 0], T * 0.05);
  if (leather) {
    for (let i = 0; i < 4; i++) k.box(T * 0.14, H * 0.012, T * 1.02, k.metal('#c9a14a', 0.3), [-W / 2 - 0.001, H * (0.2 + i * 0.2), 0], 0.001);
    k.plane(W * 0.6, H * 0.12, k.decal(item.model.slice(0, 22), { fg: '#d4af37', font: 'Georgia, serif', weight: 700 }), [0, H * 0.7, T / 2 + 0.0008]);
  }
}

function bookCover(title: string, author: string, hex: string, accent: string): THREE.Texture {
  const [cv, g] = makeCanvas(360, 512);
  g.fillStyle = hex;
  g.fillRect(0, 0, 360, 512);
  g.fillStyle = accent;
  g.fillRect(0, 300, 360, 12);
  g.fillStyle = luminance(hex) > 0.5 ? '#111' : '#fff';
  g.font = '800 34px Georgia, serif';
  g.textAlign = 'center';
  const words = title.split(' ');
  let line = '';
  let y = 120;
  for (const w of words) {
    if ((line + ' ' + w).length > 14) {
      g.fillText(line.trim(), 180, y);
      y += 42;
      line = '';
    }
    line += ' ' + w;
  }
  g.fillText(line.trim(), 180, y);
  g.font = '500 20px Georgia, serif';
  g.fillText(author, 180, 460);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function vinyl(c: BuildCtx) {
  const { k, rc, W, H, item } = c;
  const S = Math.max(W, H);
  const jacket = k.textured(albumArt(item.model, rc.label, rc.primary, rc.accent, rc.seed), 0.7);
  k.box(S, S, 0.004, jacket, [0, S / 2, 0], 0.0005);
  if (c.pose === 'display') {
    const g = k.group([S * 0.32, S / 2, -0.003]);
    k.cyl(S * 0.47, S * 0.47, 0.0015, k.plastic('#0d0d0f', 0.25, { clearcoat: 0.5 }), [0, 0, 0], [Math.PI / 2, 0, 0], 64, g);
    k.cyl(S * 0.16, S * 0.16, 0.0017, k.printed(rc.label, { bg: rc.accent, fg: '#ffffff', w: 256, h: 256 }), [0, 0, 0], [Math.PI / 2, 0, 0], 48, g);
    for (let i = 0; i < 8; i++) k.torus(S * (0.2 + i * 0.033), 0.0002, k.plastic('#2a2a2e', 0.15), [0, 0, 0.0008], [0, 0, 0], Math.PI * 2, g);
  }
}

function albumArt(title: string, artist: string, hex: string, accent: string, seed: number): THREE.Texture {
  const [cv, g] = makeCanvas(512);
  g.fillStyle = hex;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = i % 2 ? accent : mixHex(hex, '#ffffff', 0.4);
    g.lineWidth = 18;
    g.beginPath();
    g.arc(256 + ((seed * i) % 60) - 30, 230, 40 + i * 32, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = luminance(hex) > 0.5 ? '#111' : '#fff';
  g.font = '900 40px Inter, Arial, sans-serif';
  g.textAlign = 'left';
  g.fillText(artist.toUpperCase().slice(0, 18), 28, 450);
  g.font = '500 26px Inter, Arial, sans-serif';
  g.fillText(title.slice(0, 26), 28, 486);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function frame(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const art = rc.shape === 'photo' ? photoArt(rc.seed, rc.primary) : paintingArt(rc.seed, rc.primary, rc.accent, rc.shape === 'print');
  const fr = rc.shape === 'painting' ? k.wood('#6b4423', 0.5) : k.plastic(rc.secondary === '#ffffff' ? '#f4f4f2' : '#16171a', 0.4);
  const T = Math.max(0.015, D);
  const b = Math.min(W, H) * 0.05;
  k.box(W, b, T, fr, [0, H - b / 2, 0], 0.002);
  k.box(W, b, T, fr, [0, b / 2, 0], 0.002);
  k.box(b, H, T, fr, [-W / 2 + b / 2, H / 2, 0], 0.002);
  k.box(b, H, T, fr, [W / 2 - b / 2, H / 2, 0], 0.002);
  if (rc.shape !== 'painting') k.plane(W - b * 2, H - b * 2, k.plastic('#fbfaf6', 0.9), [0, H / 2, -0.001]);
  const inset = rc.shape === 'painting' ? 0 : b * 1.2;
  k.plane(W - b * 2 - inset * 2, H - b * 2 - inset * 2, new THREE.MeshStandardMaterial({ map: art, roughness: rc.shape === 'painting' ? 0.8 : 0.5 }), [0, H / 2, 0]);
  if (rc.shape !== 'painting') k.plane(W - b * 2, H - b * 2, k.glass('#ffffff', 0.08), [0, H / 2, T / 2 - 0.002]);
  void item;
}

function paintingArt(seed: number, hex: string, accent: string, print: boolean): THREE.Texture {
  const [cv, g] = makeCanvas(384, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, mixHex(hex, '#ffffff', 0.4));
  grd.addColorStop(0.6, mixHex(accent, '#ffffff', 0.2));
  grd.addColorStop(1, mixHex(hex, '#000000', 0.3));
  g.fillStyle = grd;
  g.fillRect(0, 0, 384, 512);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (print ? 8 : 140); i++) {
    g.fillStyle = `hsla(${Math.floor(rnd() * 360)},${print ? 60 : 45}%,${40 + rnd() * 30}%,${print ? 0.9 : 0.25})`;
    if (print) g.fillRect(rnd() * 300, rnd() * 420, 40 + rnd() * 120, 20 + rnd() * 140);
    else {
      g.beginPath();
      g.ellipse(rnd() * 384, rnd() * 512, 6 + rnd() * 30, 3 + rnd() * 12, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function photoArt(seed: number, hex: string): THREE.Texture {
  const [cv, g] = makeCanvas(384, 512);
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#8fb3d9');
  grd.addColorStop(0.55, '#e9d6b8');
  grd.addColorStop(1, '#3b4a3c');
  g.fillStyle = grd;
  g.fillRect(0, 0, 384, 512);
  g.fillStyle = mixHex(hex, '#2b2b2b', 0.6);
  g.beginPath();
  g.moveTo(0, 330);
  for (let x = 0; x <= 384; x += 24) g.lineTo(x, 300 - Math.abs(Math.sin(x / 50 + seed)) * 110);
  g.lineTo(384, 512);
  g.lineTo(0, 512);
  g.fill();
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function clock(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const face = clockFace(rc.label);
  if (rc.shape === 'wall' || rc.shape === 'pocket') {
    const R = W / 2;
    const g = k.group([0, R, 0]);
    k.cyl(R, R, D, rc.shape === 'pocket' ? k.metal('#d4b05a', 0.2) : k.plastic(rc.primary, 0.4), [0, 0, 0], [Math.PI / 2, 0, 0], 64, g);
    k.cyl(R * 0.9, R * 0.9, 0.0008, k.textured(face, 0.5), [0, 0, D / 2 + 0.0002], [Math.PI / 2, 0, 0], 64, g);
    hands(k, R * 0.9, D / 2 + 0.002, g);
    k.cyl(R * 0.92, R * 0.92, 0.002, k.glass('#ffffff', 0.15), [0, 0, D / 2 + 0.004], [Math.PI / 2, 0, 0], 64, g);
    if (rc.shape === 'pocket') k.torus(R * 0.18, R * 0.04, k.metal('#d4b05a', 0.2), [0, R * 1.12, 0], [0, 0, 0], Math.PI * 2, g);
    return;
  }
  const wood = k.wood(rc.primary === '#111111' ? '#5a3a1e' : '#6b4423', 0.45);
  if (rc.shape === 'regulator') {
    k.box(W, H, D, wood, [0, H / 2, 0], 0.006);
    k.box(W * 0.8, H * 0.45, 0.004, k.glass('#ffffff', 0.18), [0, H * 0.3, D / 2 + 0.002], 0.003);
    k.cyl(W * 0.32, W * 0.32, 0.001, k.textured(face, 0.5), [0, H * 0.75, D / 2 + 0.001], [Math.PI / 2, 0, 0], 48);
    hands(k, W * 0.3, D / 2 + 0.003, k.group([0, H * 0.75, 0]));
    k.cyl(0.002, 0.002, H * 0.3, k.metal('#c9a14a', 0.3), [0, H * 0.33, D * 0.3]);
    k.cyl(W * 0.12, W * 0.12, 0.004, k.metal('#c9a14a', 0.25), [0, H * 0.18, D * 0.3], [Math.PI / 2, 0, 0], 32);
    return;
  }
  // mantel / carriage
  const base = rc.shape === 'carriage' ? k.metal('#c9a14a', 0.3) : wood;
  k.box(W, H * 0.12, D, base, [0, H * 0.06, 0], 0.004);
  k.box(W * 0.86, H * 0.7, D * 0.86, base, [0, H * 0.47, 0], 0.01);
  if (rc.shape === 'carriage') k.torus(W * 0.2, 0.004, base, [0, H * 0.86, 0], [0, 0, 0], Math.PI);
  else k.cyl(W * 0.43, W * 0.43, D * 0.86, base, [0, H * 0.82, 0], [Math.PI / 2, 0, 0], 48);
  k.cyl(W * 0.3, W * 0.3, 0.001, k.textured(face, 0.5), [0, H * 0.55, D * 0.43 + 0.001], [Math.PI / 2, 0, 0], 48);
  hands(k, W * 0.28, D * 0.43 + 0.003, k.group([0, H * 0.55, 0]));
}

function hands(k: BuildCtx['k'], R: number, z: number, g: THREE.Object3D) {
  const m = k.metal('#1a1a1a', 0.3);
  const h1 = k.box(R * 0.05, R * 0.55, 0.001, m, [0, R * 0.25, z], 0, [0, 0, 0], g);
  h1.rotation.z = -0.8;
  h1.position.set(Math.sin(0.8) * R * 0.25, Math.cos(0.8) * R * 0.25, z);
  const h2 = k.box(R * 0.07, R * 0.4, 0.001, m, [0, 0, z + 0.0005], 0, [0, 0, 0], g);
  h2.rotation.z = 2.2;
  h2.position.set(-Math.sin(2.2) * R * 0.18, Math.cos(2.2) * R * 0.18, z + 0.0005);
}

function clockFace(brand: string): THREE.Texture {
  const [cv, g] = makeCanvas(512);
  g.fillStyle = '#f7f3e8';
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#1b1b1b';
  g.font = '600 46px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const nums = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  nums.forEach((n, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(n, 256 + Math.sin(a) * 190, 256 - Math.cos(a) * 190);
  });
  g.font = '500 22px Georgia, serif';
  g.fillText(brand, 256, 340);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function vase(c: BuildCtx) {
  const { k, rc, W, H } = c;
  const R = W / 2;
  const profiles: Record<string, [number, number][]> = {
    classic: [
      [0, 0],
      [R * 0.55, 0],
      [R * 0.9, H * 0.25],
      [R, H * 0.45],
      [R * 0.6, H * 0.78],
      [R * 0.4, H * 0.9],
      [R * 0.55, H],
    ],
    bud: [
      [0, 0],
      [R * 0.6, 0],
      [R, H * 0.2],
      [R * 0.6, H * 0.5],
      [R * 0.25, H * 0.75],
      [R * 0.3, H],
    ],
    amphora: [
      [0, 0],
      [R * 0.3, 0],
      [R * 0.4, H * 0.05],
      [R, H * 0.4],
      [R * 0.85, H * 0.7],
      [R * 0.35, H * 0.85],
      [R * 0.45, H],
    ],
    ribbed: [
      [0, 0],
      [R * 0.7, 0],
      [R * 0.75, H * 0.5],
      [R * 0.7, H],
    ],
    jug: [
      [0, 0],
      [R * 0.7, 0],
      [R, H * 0.3],
      [R * 0.95, H * 0.6],
      [R * 0.4, H * 0.85],
      [R * 0.45, H],
    ],
    bubble: [
      [0, 0],
      [R * 0.5, 0],
      [R, H * 0.4],
      [R * 0.9, H * 0.7],
      [R * 0.3, H * 0.9],
      [R * 0.35, H],
    ],
    cylinder: [
      [0, 0],
      [R * 0.8, 0],
      [R * 0.8, H],
    ],
    moon: [
      [0, 0],
      [R * 0.4, 0],
      [R, H * 0.45],
      [R * 0.4, H * 0.92],
      [R * 0.25, H],
    ],
  };
  const prof = profiles[rc.shape] ?? profiles.classic;
  const glass = rc.shape === 'bubble' || rc.shape === 'ribbed';
  const mat = glass
    ? new THREE.MeshPhysicalMaterial({ color: rc.primary, roughness: 0.03, transmission: 0.85, thickness: 0.01, ior: 1.5, clearcoat: 1 })
    : k.plastic(rc.primary, 0.25, { clearcoat: 0.9 });
  // add wall thickness inward
  const inner = [...prof].reverse().map(([x, y]) => [Math.max(0.0001, x - 0.004), Math.max(0.004, y)] as [number, number]);
  const m = k.lathe([...prof, ...inner], mat);
  (m.material as THREE.Material).side = THREE.DoubleSide;
  if (rc.shape === 'ribbed')
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.cyl(0.002, 0.002, H * 0.96, mat, [Math.cos(a) * R * 0.74, H / 2, Math.sin(a) * R * 0.74]);
    }
  if (!glass) k.torus(R * 0.62, 0.002, k.metal('#c9a14a', 0.3), [0, H * 0.5, 0], [Math.PI / 2, 0, 0]);
  if (rc.shape === 'jug' || rc.shape === 'amphora') for (const s of rc.shape === 'amphora' ? [-1, 1] : [1]) k.torus(H * 0.12, R * 0.07, mat, [s * R * 0.75, H * 0.72, 0], [0, 0, 0], Math.PI * 1.3);
}

export function pan(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const castIron = /cast iron/i.test(c.item.name) || rc.primary === '#111111';
  const body = castIron ? k.metal('#2a2a2c', 0.65) : k.metal(rc.primary === '#111111' ? '#c9ccd1' : rc.primary, 0.3);
  const R = W / 2;
  if (rc.shape === 'dutch') {
    const enamel = k.plastic(rc.primary, 0.25, { clearcoat: 1 });
    k.lathe(
      [
        [0, 0],
        [R * 0.9, 0],
        [R, H * 0.1],
        [R, H * 0.62],
        [R * 0.97, H * 0.62],
        [R * 0.95, H * 0.12],
        [0, H * 0.12],
      ],
      enamel,
    );
    k.lathe(
      [
        [0, H * 0.82],
        [R * 0.6, H * 0.8],
        [R * 1.02, H * 0.64],
        [R * 1.02, H * 0.6],
        [0, H * 0.6],
      ],
      enamel,
    );
    k.cyl(R * 0.12, R * 0.15, H * 0.12, k.metal('#c9a14a', 0.3), [0, H * 0.86, 0]);
    for (const s of [-1, 1]) k.box(R * 0.25, H * 0.08, R * 0.3, enamel, [s * R * 1.08, H * 0.5, 0], 0.006);
    return;
  }
  const depth = rc.shape === 'wok' ? H * 0.9 : H * 0.6;
  const prof: [number, number][] =
    rc.shape === 'wok'
      ? [
          [0, 0],
          [R * 0.3, 0.002],
          [R * 0.8, depth * 0.5],
          [R, depth],
          [R * 0.985, depth],
          [R * 0.78, depth * 0.52],
          [R * 0.3, 0.006],
          [0, 0.006],
        ]
      : [
          [0, 0],
          [R * 0.86, 0],
          [R, depth],
          [R * 0.97, depth],
          [R * 0.84, 0.006],
          [0, 0.006],
        ];
  // enamelled cast iron (any colour but black): coloured outside, matte black cooking surface
  const enamel = castIron && rc.primary !== '#111111' && rc.shape === 'skillet' ? k.plastic(rc.primary, 0.22, { clearcoat: 1 }) : null;
  const m = k.lathe(enamel ? prof.slice(0, 4) : prof, enamel ?? body);
  (m.material as THREE.Material).side = THREE.DoubleSide;
  if (enamel) (k.lathe(prof.slice(3), k.metal('#2a2a2c', 0.75)).material as THREE.Material).side = THREE.DoubleSide;
  const handleLen = D - W;
  const hMat = enamel ?? (castIron ? body : k.plastic('#1d1d1f', 0.5));
  if (handleLen > 0.02) k.box(handleLen, H * 0.12, R * 0.18, hMat, [R + handleLen / 2 - 0.005, depth * 0.85, 0], 0.006, [0, 0, 0.12]);
  else k.box(R * 0.7, H * 0.12, R * 0.15, hMat, [R * 1.25, depth * 0.85, 0], 0.006, [0, 0, 0.12]);
  if (castIron) k.box(R * 0.2, H * 0.08, R * 0.25, enamel ?? body, [-R * 1.05, depth * 0.9, 0], 0.006);
}

export function appliance(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const main = k.plastic(rc.primary, 0.3, { clearcoat: 0.5 });
  const steel = k.metal('#c9ccd1', 0.25);
  const black = k.plastic('#16171a', 0.4);
  const label = (y: number, z: number) => k.plane(W * 0.3, W * 0.075, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#333' : '#eee' }), [0, y, z]);
  switch (shape) {
    case 'espresso': {
      k.box(W, H * 0.12, D, steel, [0, H * 0.06, 0], 0.01);
      k.box(W, H * 0.75, D * 0.55, main, [0, H * 0.5, -D * 0.22], 0.015);
      k.box(W, H * 0.13, D, main, [0, H * 0.93, 0], 0.012);
      k.cyl(W * 0.12, W * 0.12, H * 0.08, steel, [0, H * 0.78, D * 0.25]);
      k.box(W * 0.06, H * 0.04, D * 0.35, black, [0, H * 0.73, D * 0.4], 0.008);
      k.cyl(W * 0.1, W * 0.08, H * 0.12, k.plastic('#f6f4ef', 0.3), [0, H * 0.18, D * 0.25]);
      k.part(k.cyl(W * 0.08, W * 0.08, 0.01, steel, [-W * 0.3, H * 0.62, D * 0.06], [Math.PI / 2, 0, 0]));
      label(H * 0.45, D * 0.06);
      return;
    }
    case 'coffee': {
      k.box(W, H * 0.1, D, black, [0, H * 0.05, 0], 0.01);
      k.box(W, H, D * 0.4, main, [0, H * 0.5, -D * 0.3], 0.015);
      k.box(W, H * 0.18, D, main, [0, H * 0.91, 0], 0.012);
      const carafe = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transmission: 0.9, thickness: 0.005 });
      k.cyl(W * 0.32, W * 0.36, H * 0.38, carafe, [0, H * 0.3, D * 0.15]);
      k.cyl(W * 0.3, W * 0.34, H * 0.2, k.plastic('#2a160b', 0.2), [0, H * 0.21, D * 0.15]);
      label(H * 0.9, D * 0.5 + 0.001);
      return;
    }
    case 'blender':
    case 'mixer': {
      if (shape === 'mixer') {
        k.box(W * 0.4, H * 0.08, D * 0.9, main, [0, H * 0.04, 0], 0.02);
        k.box(W * 0.3, H * 0.6, D * 0.25, main, [0, H * 0.35, -D * 0.33], 0.03);
        k.capsule(H * 0.13, D * 0.45, main, [0, H * 0.8, -D * 0.05], [Math.PI / 2, 0, 0]);
        k.lathe(
          [
            [0, 0],
            [W * 0.2, 0.01],
            [W * 0.32, H * 0.32],
            [W * 0.31, H * 0.32],
            [W * 0.19, 0.02],
          ],
          steel,
          [0, H * 0.08, D * 0.12],
        );
        return;
      }
      k.box(W * 0.8, H * 0.28, D * 0.8, main, [0, H * 0.14, 0], 0.03);
      k.part(k.cyl(W * 0.08, W * 0.08, 0.012, steel, [0, H * 0.14, D * 0.4 + 0.006], [Math.PI / 2, 0, 0]));
      const jar = new THREE.MeshPhysicalMaterial({ color: '#f2f6f8', roughness: 0.04, transmission: 0.88, thickness: 0.006 });
      k.box(W * 0.6, H * 0.6, D * 0.6, jar, [0, H * 0.6, 0], 0.03);
      k.box(W * 0.62, H * 0.08, D * 0.62, black, [0, H * 0.94, 0], 0.02);
      label(H * 0.14, D * 0.401);
      return;
    }
    case 'airfryer': {
      k.box(W, H, D, main, [0, H / 2, 0], W * 0.2);
      k.box(W * 0.8, H * 0.45, 0.02, black, [0, H * 0.3, D / 2], 0.03);
      k.box(W * 0.35, H * 0.06, 0.03, k.plastic(rc.secondary, 0.4), [0, H * 0.42, D / 2 + 0.02], 0.01);
      k.plane(W * 0.4, H * 0.12, k.screen('meter', '#ff7a1a', 2.4, c.cracked), [0, H * 0.82, D / 2 + 0.001]);
      label(H * 0.68, D / 2 + 0.001);
      return;
    }
    case 'hairdryer': {
      k.capsule(H * 0.2, W * 0.55, main, [0, H * 0.75, 0], [0, 0, Math.PI / 2]);
      k.cyl(H * 0.14, H * 0.12, W * 0.18, black, [W * 0.42, H * 0.75, 0], [0, 0, Math.PI / 2]);
      k.capsule(H * 0.1, H * 0.42, main, [-W * 0.08, H * 0.35, 0], [0, 0, 0.18]);
      for (let i = 0; i < 2; i++) k.part(k.box(0.006, 0.012, 0.004, k.plastic(rc.accent), [-W * 0.02, H * (0.45 + i * 0.06), H * 0.1], 0.001));
      return;
    }
    case 'fountain':
    case 'feeder': {
      k.cyl(W * 0.5, W * 0.45, H * 0.3, main, [0, H * 0.15, 0], [0, 0, 0], 48);
      k.cyl(W * 0.42, W * 0.42, 0.004, new THREE.MeshPhysicalMaterial({ color: '#9fd3f2', roughness: 0.02, transmission: 0.7, thickness: 0.01 }), [0, H * 0.28, 0]);
      if (shape === 'feeder') {
        k.cyl(W * 0.3, W * 0.3, H * 0.62, new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transmission: 0.8, thickness: 0.004 }), [0, H * 0.62, -W * 0.08], [0, 0, 0], 32);
        for (let i = 0; i < 20; i++) k.sphere(0.006, k.plastic('#8a5a2b', 0.8), [k.r.float(-W * 0.2, W * 0.2), H * (0.35 + k.r.float(0, 0.5)), -W * 0.08 + k.r.float(-W * 0.15, W * 0.15)]);
      } else {
        k.cyl(W * 0.12, W * 0.16, H * 0.3, k.plastic(rc.secondary, 0.3), [0, H * 0.45, 0]);
      }
      return;
    }
    default:
      k.box(W, H, D, main, [0, H / 2, 0], 0.02);
      label(H * 0.5, D / 2 + 0.001);
  }
}

export { labelTexture };
