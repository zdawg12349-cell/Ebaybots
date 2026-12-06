import * as THREE from 'three';
import { cached, makeCanvas, type Kit, type Vec3 } from '../kit';
import { colorHex, mixHex, luminance } from '../../catalog/colors';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BuildCtx } from '../types';

/* Phones, tablets, laptops, screens, GPUs, cameras, lenses, audio, watches, drones,
   keyboards, mice, consoles, controllers, handhelds and misc devices. */

const BLACK = '#111214';
const DARK = '#1c1d21';

function bezel(k: Kit, w: number, h: number, d: number, frame: THREE.Material, screenMat: THREE.Material, pos: Vec3, r: number, border: number, parent?: THREE.Object3D) {
  k.box(w, h, d, frame, pos, r, [0, 0, 0], parent);
  k.box(w - border * 2, h - border * 2, 0.0008, k.plastic(BLACK, 0.2, { wear: 0.3 }), [pos[0], pos[1], pos[2] + d / 2 + 0.0002], Math.max(0.0005, r * 0.6), [0, 0, 0], parent);
  k.plane(w - border * 2.6, h - border * 2.6, screenMat, [pos[0], pos[1], pos[2] + d / 2 + 0.0008], [0, 0, 0], parent);
}

export function phone(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const body = k.metal(rc.primary, 0.35);
  const back = k.plastic(rc.primary, 0.25, { clearcoat: 0.8 });
  const screen = k.screen(c.screenOn ? 'ui' : 'off', rc.accent, W / H, c.cracked);
  if (shape === 'fold') {
    // two halves, opened to a slight angle
    const half = W / 2;
    const g1 = k.group([-half / 2, H / 2, 0], [0, 0.18, 0]);
    const g2 = k.group([half / 2, H / 2, 0], [0, -0.18, 0]);
    bezel(k, half, H, D / 2, body, screen, [0, 0, 0], 0.004, 0.0015, g1);
    bezel(k, half, H, D / 2, body, screen, [0, 0, 0], 0.004, 0.0015, g2);
    k.cyl(D / 3, D / 3, H * 0.98, k.metal('#8b8f97', 0.3), [0, H / 2, -D / 4], [0, 0, 0], 16);
    // camera on the back of the left half (group-local: the half is centred on g1's origin)
    cameraBump(k, rc, [-half * 0.18, H * 0.34, -D / 4 - 0.001], W * 0.18, true, g1);
    return;
  }
  if (shape === 'flip') {
    const g = k.group([0, H / 4, 0]);
    k.box(W, H / 2, D * 1.6, body, [0, 0, 0], 0.008, [0, 0, 0], g);
    k.plane(W * 0.86, H * 0.44, screen, [0, 0, D * 0.8 + 0.0005], [0, 0, 0], g);
    const top = k.group([0, H / 2, -D * 0.4], [-0.12, 0, 0]);
    k.box(W, H / 2, D * 1.6, back, [0, H / 4, 0], 0.008, [0, 0, 0], top);
    k.plane(W * 0.86, H * 0.44, screen, [0, H / 4, D * 0.8 + 0.0005], [0, 0, 0], top);
    k.box(W * 0.5, H * 0.12, 0.001, k.screen('watch', rc.accent, 4, 0), [0, H * 0.32, -D * 0.8 - 0.0006], 0.002, [0, Math.PI, 0], top);
    return;
  }
  const r = Math.min(W, H) * 0.12;
  bezel(k, W, H, D, body, screen, [0, H / 2, 0], r, W * 0.03);
  // back glass
  k.box(W * 0.985, H * 0.985, 0.0006, back, [0, H / 2, -D / 2 - 0.0002], r * 0.95);
  cameraBump(k, rc, [-W * 0.22, H * 0.84, -D / 2 - 0.001], W * 0.42, c.r.chance(0.5));
  // side buttons
  k.part(k.box(0.0012, H * 0.08, D * 0.35, body, [W / 2 + 0.0005, H * 0.72, 0], 0.0005));
  k.part(k.box(0.0012, H * 0.05, D * 0.35, body, [-W / 2 - 0.0005, H * 0.78, 0], 0.0005));
  k.part(k.box(0.0012, H * 0.05, D * 0.35, body, [-W / 2 - 0.0005, H * 0.71, 0], 0.0005));
  // logo on back
  k.plane(
    W * 0.45,
    W * 0.11,
    k.decal(rc.label, { fg: mixHex(rc.primary, luminance(rc.primary) > 0.5 ? '#000000' : '#ffffff', 0.45), w: 512, h: 128 }),
    [0, H * 0.45, -D / 2 - 0.0009],
    [0, Math.PI, 0],
  );
  // speaker grille + port
  k.box(W * 0.16, 0.0012, D * 0.4, k.plastic(BLACK, 0.6), [0, 0.0004, 0], 0.0005);
  // front notch
  k.box(W * 0.25, H * 0.022, 0.0005, k.plastic(BLACK, 0.2), [0, H * 0.965, D / 2 + 0.001], H * 0.011);
}

function cameraBump(k: Kit, rc: { primary: string }, pos: Vec3, size: number, triple: boolean, parent?: THREE.Object3D) {
  const g = k.group(pos, [0, Math.PI, 0], parent);
  k.box(size, size, 0.0018, k.plastic(mixHex(rc.primary, '#000000', 0.15), 0.25, { clearcoat: 1 }), [0, 0, 0], size * 0.22, [0, 0, 0], g);
  const lens = (x: number, y: number, r: number) => {
    k.cyl(r, r, 0.0022, k.metal('#2a2c30', 0.25), [x, y, 0.001], [Math.PI / 2, 0, 0], 24, g);
    k.cyl(r * 0.7, r * 0.7, 0.0024, k.glass('#0b1430', 0.95, 0.02), [x, y, 0.0012], [Math.PI / 2, 0, 0], 24, g);
  };
  const s = size * 0.24;
  lens(-size * 0.22, size * 0.22, s);
  lens(-size * 0.22, -size * 0.22, s);
  if (triple) lens(size * 0.22, 0, s);
  k.sphere(size * 0.05, k.plastic('#fff6d8', 0.3), [size * 0.24, size * 0.28, 0.0008], undefined, g);
}

export function tablet(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const reader = rc.shape === 'ereader';
  const body = reader ? k.plastic(rc.primary, 0.55) : k.metal(rc.primary, 0.32);
  const screen = k.screen(reader ? 'reader' : c.screenOn ? 'photo' : 'off', rc.accent, W / H, c.cracked);
  bezel(k, W, H, D, body, screen, [0, H / 2, 0], Math.min(W, H) * 0.06, reader ? W * 0.07 : W * 0.035);
  if (!reader) cameraBump(k, rc, [-W * 0.38, H * 0.92, -D / 2 - 0.001], W * 0.14, false);
  k.plane(W * 0.3, W * 0.075, k.decal(rc.label, { fg: mixHex(rc.primary, '#888888', 0.6) }), [0, H * 0.5, -D / 2 - 0.0008], [0, Math.PI, 0]);
  k.part(k.box(0.0012, H * 0.05, D * 0.4, body, [W / 2 + 0.0005, H * 0.85, 0], 0.0005));
}

export function laptop(c: BuildCtx) {
  const { k, rc, W, D } = c;
  const T = c.H; // closed thickness
  const shell = k.metal(rc.primary, 0.38);
  const baseT = T * 0.55;
  k.box(W, baseT, D, shell, [0, baseT / 2, 0], Math.min(0.006, baseT * 0.45));
  // keyboard deck
  const deck = k.group([0, baseT + 0.0002, -D * 0.1]);
  k.box(W * 0.86, 0.0006, D * 0.42, k.plastic(DARK, 0.6, { wear: 0.4 }), [0, 0, 0], 0.001, [0, 0, 0], deck);
  const keyMat = k.plastic(luminance(rc.primary) > 0.6 ? '#2a2b2f' : BLACK, 0.55);
  const cols = 14;
  const rows = 5;
  const kw = (W * 0.84) / cols;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      if (r === rows - 1 && i > 3 && i < 10) {
        if (i === 4) k.box(kw * 6 - 0.001, 0.0012, kw * 0.82, keyMat, [(-cols / 2 + 7) * kw, 0.0007, (-rows / 2 + r + 0.5) * kw * 0.95], 0.0005, [0, 0, 0], deck);
        continue;
      }
      const key = k.box(kw * 0.86, 0.0012, kw * 0.82, keyMat, [(-cols / 2 + i + 0.5) * kw, 0.0007, (-rows / 2 + r + 0.5) * kw * 0.95], 0.0005, [0, 0, 0], deck);
      if (k.r.chance(0.12)) k.part(key);
    }
  }
  // trackpad
  k.box(W * 0.36, 0.0004, D * 0.26, k.plastic(mixHex(rc.primary, '#000000', 0.08), 0.3), [0, baseT + 0.0002, D * 0.3], 0.004);
  // ports
  for (let i = 0; i < 2; i++) k.box(0.001, baseT * 0.3, 0.008, k.plastic(BLACK), [-W / 2 - 0.0002, baseT * 0.5, -D * 0.2 + i * 0.012], 0.0005);
  // lid: open ~105° (display pose) or closed (packed)
  const lidT = T * 0.45;
  const open = c.pose === 'display' ? -1.83 : 0;
  const hinge = k.group([0, baseT, -D / 2 + 0.001], [open, 0, 0]);
  const lidZ = D / 2;
  k.box(W, lidT, D, shell, [0, lidT / 2, lidZ], Math.min(0.006, lidT * 0.45), [0, 0, 0], hinge);
  if (open) {
    k.plane(W * 0.94, D * 0.88, k.screen(c.screenOn ? 'code' : 'off', rc.accent, W / D, c.cracked), [0, -0.0003, lidZ + 0.003], [Math.PI / 2, 0, Math.PI], hinge);
    k.box(W * 0.97, 0.0003, D * 0.94, k.plastic(BLACK, 0.3), [0, -0.0001, lidZ + 0.002], 0.003, [0, 0, 0], hinge);
  }
  k.plane(W * 0.22, W * 0.06, k.decal(rc.label, { fg: mixHex(rc.primary, '#ffffff', 0.5) }), [0, lidT + 0.0004, lidZ], [-Math.PI / 2, 0, 0], hinge);
}

export function screenTv(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const monitor = rc.shape === 'monitor';
  const frameMat = k.plastic(monitor ? DARK : '#16171a', 0.45);
  const panelH = monitor ? H * 0.72 : H * 0.88;
  const panelD = monitor ? Math.min(0.03, D * 0.2) : Math.min(0.03, D * 0.5);
  const yC = monitor ? H - panelH / 2 : H * 0.12 + panelH / 2;
  k.box(W, panelH, panelD, frameMat, [0, yC, 0], 0.004);
  k.plane(W * 0.985, panelH * 0.975, k.screen(c.screenOn ? (monitor ? 'code' : 'game') : 'off', rc.accent, W / panelH, c.cracked), [0, yC, panelD / 2 + 0.0006]);
  // back hump
  k.box(W * 0.6, panelH * 0.55, panelD * 1.6, k.plastic('#26272b', 0.6), [0, yC - panelH * 0.05, -panelD * 0.8], 0.01);
  k.plane(W * 0.08, W * 0.016, k.decal(rc.label, { fg: '#c9ccd2' }), [0, yC - panelH / 2 + W * 0.012, panelD / 2 + 0.0008]);
  if (monitor) {
    k.box(0.04, H * 0.42, 0.025, k.metal('#3a3c42', 0.35), [0, H * 0.22, -panelD * 1.1], 0.006);
    k.box(W * 0.35, 0.012, D * 0.7, k.metal('#2f3136', 0.4), [0, 0.006, -panelD * 0.6], 0.004);
  } else {
    for (const s of [-1, 1]) {
      k.box(0.05, H * 0.12, 0.02, k.metal('#2d2f34', 0.3), [s * W * 0.38, H * 0.06, 0], 0.004, [0, 0, s * 0.35]);
      k.box(0.07, 0.01, D * 2.2, k.metal('#2d2f34', 0.3), [s * W * 0.4, 0.005, 0], 0.004);
    }
  }
}

export function gpu(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  // W=length, H=slot height (thickness), D=height of the card. Displayed lying flat: fans up.
  const L = W;
  const T = H;
  const Ht = D;
  const shroud = k.plastic(rc.primary, 0.4);
  k.box(L, T * 0.7, Ht, shroud, [0, T * 0.45, 0], 0.006);
  const nFans = L > 0.26 ? 3 : 2;
  const fanR = Math.min(Ht * 0.42, L / nFans / 2.15);
  for (let i = 0; i < nFans; i++) {
    const x = (-((nFans - 1) / 2) + i) * fanR * 2.2;
    k.cyl(fanR, fanR, 0.003, k.plastic(BLACK, 0.5), [x, T * 0.8 + 0.001, 0], [0, 0, 0], 40);
    k.torus(fanR, 0.0025, k.plastic(rc.accent, 0.35), [x, T * 0.8 + 0.002, 0], [Math.PI / 2, 0, 0]);
    const blades = new THREE.Group();
    blades.position.set(x, T * 0.8 + 0.003, 0);
    k.root.add(blades);
    for (let b = 0; b < 9; b++) {
      const blade = k.box(fanR * 0.82, 0.0012, fanR * 0.28, k.plastic('#1d1e22', 0.5), [0, 0, 0], 0.0005, [0.25, (b / 9) * Math.PI * 2, 0], blades);
      blade.position.set(Math.cos((b / 9) * Math.PI * 2) * fanR * 0.48, 0, -Math.sin((b / 9) * Math.PI * 2) * fanR * 0.48);
    }
    k.cyl(fanR * 0.28, fanR * 0.28, 0.004, k.plastic(BLACK, 0.4), [x, T * 0.8 + 0.004, 0]);
    k.plane(fanR * 0.5, fanR * 0.14, k.decal(rc.label, { fg: '#ffffff' }), [x, T * 0.8 + 0.0062, 0], [-Math.PI / 2, 0, 0]);
  }
  // backplate & PCB edge
  k.box(L * 0.98, 0.002, Ht * 0.98, k.metal(mixHex(rc.primary, '#000000', 0.3), 0.4), [0, T * 0.08, 0], 0.002);
  k.box(L * 0.55, 0.0016, 0.008, k.metal('#d4a640', 0.3), [-L * 0.1, T * 0.12, Ht / 2 + 0.004], 0.0004);
  // bracket
  k.box(0.002, T * 1.1, Ht * 1.05, k.metal('#b9bcc2', 0.25), [-L / 2 - 0.001, T * 0.5, 0], 0.0005);
  // power connectors
  k.box(0.02, 0.006, 0.01, k.plastic(BLACK), [L * 0.3, T * 0.82, -Ht / 2 + 0.006], 0.001);
  // RGB strip
  k.box(L * 0.6, 0.002, 0.004, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 0.8 }), [0, T * 0.82, -Ht / 2 + 0.002], 0.001);
}

export function camera(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const body = k.leather(shape === 'vintage' ? '#1a1a1a' : '#151618', 0.75);
  const metalTop = k.metal(shape === 'vintage' ? '#c8c9cc' : rc.primary === '#111111' ? '#2b2c30' : rc.primary, 0.3);
  if (shape === 'instant') {
    k.box(W, H, D, k.plastic(rc.primary, 0.5), [0, H / 2, 0], Math.min(W, H) * 0.12);
    k.cyl(H * 0.3, H * 0.3, 0.012, k.plastic(BLACK, 0.4), [0, H * 0.45, D / 2 + 0.006], [Math.PI / 2, 0, 0]);
    k.cyl(H * 0.18, H * 0.18, 0.014, k.glass('#0a1022', 0.95), [0, H * 0.45, D / 2 + 0.007], [Math.PI / 2, 0, 0]);
    k.box(W * 0.6, 0.004, 0.006, k.plastic(BLACK), [0, H * 0.12, D / 2 + 0.001]);
    k.box(W * 0.18, H * 0.14, 0.004, k.plastic('#e8e8e8', 0.3), [-W * 0.3, H * 0.82, D / 2 + 0.002], 0.003);
    k.plane(W * 0.3, W * 0.07, k.decal(rc.label, { fg: '#ffffff' }), [W * 0.18, H * 0.85, D / 2 + 0.0012]);
    return;
  }
  const bodyD = shape === 'compact' ? D * 0.9 : D * 0.55;
  k.box(W, H * 0.78, bodyD, body, [0, H * 0.39, -D / 2 + bodyD / 2], 0.006);
  k.box(W * 0.98, H * 0.18, bodyD * 0.98, metalTop, [0, H * 0.78 + H * 0.06, -D / 2 + bodyD / 2], 0.004);
  if (shape === 'dslr') k.box(W * 0.3, H * 0.22, bodyD * 0.8, metalTop, [0, H * 0.9, -D / 2 + bodyD / 2], 0.006);
  // grip
  if (shape !== 'compact' && shape !== 'vintage') k.box(W * 0.22, H * 0.74, bodyD * 1.35, body, [W * 0.38, H * 0.39, -D / 2 + bodyD * 0.65], 0.012);
  // dials
  k.part(k.cyl(W * 0.06, W * 0.06, H * 0.08, k.metal('#2c2d31', 0.35), [W * 0.32, H * 0.97, -D / 2 + bodyD * 0.5]));
  k.part(k.cyl(W * 0.05, W * 0.05, H * 0.06, k.metal('#2c2d31', 0.35), [-W * 0.32, H * 0.95, -D / 2 + bodyD * 0.5]));
  k.part(k.cyl(W * 0.025, W * 0.025, H * 0.04, k.metal('#c03b30', 0.4), [W * 0.4, H * 0.92, -D / 2 + bodyD * 0.85]));
  // lens
  const lensLen = shape === 'compact' ? D * 0.15 : D * 0.5;
  const lensR = Math.min(W, H) * (shape === 'compact' ? 0.28 : 0.34);
  const z0 = -D / 2 + bodyD;
  k.cyl(lensR * 1.08, lensR * 1.08, 0.006, k.metal('#2c2d31', 0.3), [-W * 0.05, H * 0.42, z0 + 0.003], [Math.PI / 2, 0, 0]);
  k.cyl(lensR, lensR * 0.96, lensLen, k.plastic(BLACK, 0.5), [-W * 0.05, H * 0.42, z0 + lensLen / 2], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) k.torus(lensR * 1.003, 0.0015, k.rubber(), [-W * 0.05, H * 0.42, z0 + lensLen * (0.3 + i * 0.05)], [0, 0, 0]);
  k.cyl(lensR * 0.75, lensR * 0.75, 0.002, k.glass('#1b2550', 0.92, 0.02), [-W * 0.05, H * 0.42, z0 + lensLen + 0.001], [Math.PI / 2, 0, 0]);
  k.torus(lensR * 0.86, 0.0012, k.metal('#d0d2d6', 0.2), [-W * 0.05, H * 0.42, z0 + lensLen + 0.0012]);
  k.plane(W * 0.32, W * 0.08, k.decal(rc.label, { fg: '#e9eaee' }), [-W * 0.05, H * 0.9, -D / 2 + bodyD + 0.0005]);
  if (shape === 'vintage') k.box(W * 0.2, H * 0.12, 0.01, k.glass('#8fa7c9', 0.6), [-W * 0.3, H * 0.86, -D / 2 + bodyD * 0.98], 0.002);
  // back screen
  k.plane(W * 0.5, H * 0.42, k.screen('off', rc.accent, 1.3, c.cracked), [-W * 0.1, H * 0.42, -D / 2 - 0.0006], [0, Math.PI, 0]);
}

export function lens(c: BuildCtx) {
  const { k, rc, W, D } = c;
  const R = W / 2;
  const L = D;
  const g = k.group([0, R, 0], [Math.PI / 2, 0, 0]);
  const barrel = k.plastic(rc.primary === '#ffffff' ? '#e9e9ea' : BLACK, 0.5);
  k.cyl(R * 0.92, R * 0.86, L * 0.35, barrel, [0, -L * 0.3, 0], [0, 0, 0], 48, g);
  k.cyl(R, R, L * 0.4, k.rubber('#202124'), [0, L * 0.06, 0], [0, 0, 0], 48, g);
  for (let i = 0; i < 14; i++) k.torus(R * 1.002, 0.0014, k.rubber('#151517'), [0, -L * 0.12 + i * L * 0.026, 0], [Math.PI / 2, 0, 0], Math.PI * 2, g);
  k.cyl(R * 1.02, R * 0.98, L * 0.22, barrel, [0, L * 0.37, 0], [0, 0, 0], 48, g);
  k.torus(R * 0.98, 0.0016, k.plastic(rc.accent === '#ffffff' ? '#c62d2d' : rc.accent, 0.3), [0, L * 0.47, 0], [Math.PI / 2, 0, 0], Math.PI * 2, g);
  k.cyl(R * 0.8, R * 0.8, 0.003, k.glass('#1d2a5c', 0.92, 0.01), [0, L * 0.49, 0], [0, 0, 0], 48, g);
  k.cyl(R * 0.62, R * 0.62, L * 0.06, k.metal('#c9cbd0', 0.2), [0, -L * 0.5, 0], [0, 0, 0], 48, g);
  k.plane(R * 1.2, R * 0.22, k.decal(rc.label, { fg: '#f2f2f2' }), [0, -L * 0.25, R * 0.93], [0, 0, 0], g);
}

export function headphones(c: BuildCtx) {
  const { k, rc, W, H } = c;
  const shell = k.plastic(rc.primary, 0.4);
  const pad = k.leather(mixHex(rc.primary, '#000000', 0.5), 0.75);
  const cupR = W * 0.22;
  const span = W * 0.42;
  // headband arc
  const pts: Vec3[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * (i / 16);
    pts.push([-Math.cos(a) * span, H * 0.38 + Math.sin(a) * H * 0.55, 0]);
  }
  k.tube(pts, 0.008, shell);
  const inner: Vec3[] = pts.map(([x, y]) => [x * 0.93, y - 0.006, 0] as Vec3);
  k.tube(inner, 0.006, pad);
  for (const s of [-1, 1]) {
    const g = k.group([s * span, H * 0.28, 0], [0, 0, 0]);
    k.cyl(cupR, cupR * 0.92, 0.03, shell, [0, 0, 0], [0, 0, Math.PI / 2], 40, g);
    k.torus(cupR * 0.78, cupR * 0.22, pad, [-s * 0.018, 0, 0], [0, Math.PI / 2, 0], Math.PI * 2, g);
    k.cyl(cupR * 0.6, cupR * 0.6, 0.002, k.metal(rc.accent, 0.3), [s * 0.0155, 0, 0], [0, 0, Math.PI / 2], 40, g);
    k.plane(cupR * 0.9, cupR * 0.22, k.decal(rc.label, { fg: luminance(rc.accent) > 0.5 ? '#222' : '#eee' }), [s * 0.0168, 0, 0], [0, (s * Math.PI) / 2, 0], g);
    k.box(0.004, H * 0.12, 0.01, k.metal('#9a9da3', 0.25), [0, cupR + H * 0.04, 0], 0.001, [0, 0, 0], g);
  }
}

export function earbuds(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const caseMat = k.plastic(rc.primary, 0.3, { clearcoat: 0.6 });
  k.box(W, H * 0.62, D, caseMat, [0, H * 0.31, 0], Math.min(D * 0.48, W * 0.3));
  const lid = k.group([0, H * 0.62, -D / 2], [c.pose === 'display' ? -1.9 : 0, 0, 0]);
  k.box(W, H * 0.38, D, caseMat, [0, H * 0.19 - 0.0015, D / 2], Math.min(D * 0.48, W * 0.3), [0, 0, 0], lid);
  k.sphere(0.0012, k.plastic('#3bdc7a', 0.3), [0, H * 0.3, D / 2 + 0.0002]);
  if (c.pose === 'display') {
    for (const s of [-1, 1]) {
      const b = k.group([s * W * 0.2, H * 0.62, 0]);
      k.sphere(W * 0.14, caseMat, [0, W * 0.08, 0], [1, 0.9, 1], b);
      k.capsule(W * 0.05, H * 0.2, caseMat, [0, -H * 0.05, 0], [0, 0, 0], b);
    }
  }
  k.plane(W * 0.4, W * 0.1, k.decal(rc.label, { fg: mixHex(rc.primary, '#000000', 0.4) }), [0, H * 0.18, D / 2 + 0.0004]);
}

export function speaker(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const grille = k.fabric(rc.primary, 'mesh');
  if (shape === 'soundbar') {
    k.box(W, H, D, grille, [0, H / 2, 0], H * 0.4);
    k.box(W * 0.99, H * 0.2, D * 0.99, k.plastic(DARK, 0.5), [0, H * 0.9, 0], H * 0.08);
    k.plane(W * 0.08, W * 0.02, k.decal(rc.label, { fg: '#dddddd' }), [W * 0.38, H * 0.5, D / 2 + 0.001]);
    return;
  }
  if (shape === 'smart') {
    k.cyl(W / 2, W / 2, H * 0.9, grille, [0, H * 0.45, 0], [0, 0, 0], 48);
    k.cyl(W / 2, W / 2, H * 0.1, k.plastic(rc.primary, 0.35), [0, H * 0.95, 0], [0, 0, 0], 48);
    k.torus(W * 0.36, 0.002, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 0.9 }), [0, H + 0.001, 0], [Math.PI / 2, 0, 0]);
    return;
  }
  const g = k.group([0, H / 2, 0], [0, 0, Math.PI / 2]);
  const R = Math.min(H, D) / 2;
  k.cyl(R, R, W * 0.86, grille, [0, 0, 0], [0, 0, 0], 48, g);
  for (const s of [-1, 1]) k.cyl(R * 1.02, R * 1.02, W * 0.07, k.rubber(mixHex(rc.primary, '#000000', 0.45)), [0, s * W * 0.465, 0], [0, 0, 0], 48, g);
  k.box(W * 0.5, 0.004, R * 0.5, k.rubber(mixHex(rc.primary, '#000000', 0.45)), [0, H * 0.5 + 0.0005, 0], 0.001);
  for (let i = 0; i < 4; i++) k.part(k.cyl(0.004, 0.004, 0.002, k.rubber('#2a2a2a'), [-0.015 + i * 0.01, H * 0.5 + 0.0028, 0]));
  k.plane(W * 0.35, W * 0.08, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#222' : '#fff' }), [0, H / 2, R + 0.0015]);
  if (shape === 'party') k.torus(R * 0.7, 0.003, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 1 }), [0, H / 2, R + 0.002], [0, 0, 0]);
}

export function watch(c: BuildCtx) {
  const shape = c.rc.shape;
  if (shape.startsWith('smart') || shape === 'band' || shape === 'digital') smartWatch(c);
  else analogWatch(c);
}

function smartWatch(c: BuildCtx) {
  const { k, rc, W, H } = c;
  const shape = rc.shape;
  const caseR = W / 2;
  const steel = k.metal(rc.secondary && luminance(rc.secondary) > 0.6 ? '#d7d9dd' : '#c9ccd1', 0.22);
  const strapMat = k.rubber(rc.primary, 0.7);
  const g = k.group([0, caseR * 1.05, 0], [-0.25, 0, 0]);
  const sq = shape !== 'band';
  if (sq) k.box(W, W * 1.2, H, steel, [0, 0, 0], W * 0.18, [0, 0, 0], g);
  else k.box(W * 0.5, W * 1.1, H * 0.7, k.plastic(BLACK, 0.3), [0, 0, 0], W * 0.12, [0, 0, 0], g);
  k.plane(sq ? W * 0.84 : W * 0.38, sq ? W * 1.02 : W * 0.9, k.screen(c.screenOn ? 'watch' : 'off', rc.accent, 0.82, c.cracked), [0, 0, H / 2 + 0.0004], [0, 0, 0], g);
  if (sq) k.part(k.cyl(0.0022, 0.0022, 0.003, steel, [W / 2 + 0.0012, W * 0.2, 0], [0, 0, Math.PI / 2], 16, g));
  // strap loop
  const strapW = W * 0.82;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    pts.push(new THREE.Vector3(0, Math.cos(a) * caseR * 1.55 - caseR * 0.15, Math.sin(a) * caseR * 1.25 - caseR * 1.05));
  }
  k.add(strapGeometry(new THREE.CatmullRomCurve3(pts, true), strapW, 0.003, 60), strapMat, [0, 0, 0], [0, 0, 0], g);
}

function variantOf(c: BuildCtx, key: string): string | undefined {
  for (const [k2, v] of c.item.variant) if (k2 === key) return v;
  return undefined;
}

/** A flat band (width along x) swept along a curve in the y-z plane. */
function strapGeometry(curve: THREE.Curve<THREE.Vector3>, width: number, thick: number, steps: number): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  sh.moveTo(-width / 2, -thick / 2);
  sh.lineTo(width / 2, -thick / 2);
  sh.lineTo(width / 2, thick / 2);
  sh.lineTo(-width / 2, thick / 2);
  return new THREE.ExtrudeGeometry(sh, { steps, extrudePath: curve, bevelEnabled: false });
}

const GOLD = '#d4af5a';
const STEEL = '#c9ccd1';

/**
 * Analog wristwatch shown on a display cushion: revolved case, ring bezel (with a printed
 * insert on divers), a dial in the listing's dial colour, hands at 10:09, crown, lugs, and a
 * bracelet, leather strap or NATO strap that follows the item's variant.
 */
function analogWatch(c: BuildCtx) {
  const { k, rc, W, D } = c;
  const shape = rc.shape; // dive | chrono | dress | field
  const R = W / 2;
  // dims are width × height × depth: depth is the case thickness (≈ 0.3 of the diameter)
  const T = Math.min(Math.max(D, R * 0.42), R * 0.75);
  const dialName = variantOf(c, 'Dial');
  const dialHex = dialName ? colorHex(dialName, rc.primary) : rc.primary;
  const material = variantOf(c, 'Material') ?? 'Steel';
  const strap = variantOf(c, 'Strap') ?? (shape === 'dress' ? 'Leather Strap' : 'Steel Bracelet');
  const caseHex = material === 'Yellow Gold' ? GOLD : STEEL;
  const caseMat = k.metal(caseHex, 0.16);
  const trimMat = material === 'Two-Tone' ? k.metal(GOLD, 0.18) : caseMat;
  const lightDial = luminance(dialHex) > 0.6;

  // face toward +z, tipped back a little like on a watch cushion
  const g = k.group([0, 0, 0], [-0.2, 0, 0]);
  const zb = -T * 0.5;
  const zf = T * 0.26;
  const revolve = (profile: [number, number][], mat: THREE.Material) => k.lathe(profile, mat, [0, 0, 0], [Math.PI / 2, 0, 0], g);

  // case middle + domed case back
  revolve(
    [
      [0.0001, zb - T * 0.06],
      [R * 0.55, zb - T * 0.05],
      [R * 0.8, zb],
      [R * 0.9, zb + T * 0.06],
      [R * 0.96, zb + T * 0.2],
      [R * 0.96, zf - T * 0.06],
      [R * 0.92, zf],
      [R * 0.78, zf],
    ],
    caseMat,
  );

  // bezel
  if (shape === 'dive') {
    const top = zf + T * 0.2;
    revolve(
      [
        [R * 0.78, zf],
        [R * 0.995, zf],
        [R, zf + T * 0.03],
        [R, top - T * 0.03],
        [R * 0.985, top],
        [R * 0.78, top],
        [R * 0.78, zf],
      ],
      trimMat,
    );
    const insertHex = lightDial ? '#15171c' : mixHex(dialHex, '#000000', 0.2);
    k.add(new THREE.RingGeometry(R * 0.79, R * 0.965, 72), bezelInsertMat(k, insertHex), [0, 0, top + 0.0002], [0, 0, 0], g);
  } else {
    const top = zf + T * (shape === 'dress' ? 0.08 : 0.12);
    revolve(
      [
        [R * 0.78, zf],
        [R * 0.95, zf],
        [R * 0.93, top - T * 0.03],
        [R * 0.84, top],
        [R * 0.79, top - T * 0.02],
        [R * 0.78, zf],
      ],
      trimMat,
    );
  }

  // dial, hands and crystal
  const zDial = zf - T * 0.03;
  k.add(new THREE.CircleGeometry(R * 0.785, 72), analogDialMat(k, dialHex, rc.label, shape), [0, 0, zDial], [0, 0, 0], g);
  const handMat = k.metal(lightDial ? '#262a33' : '#eceef2', 0.2);
  const lume = k.plastic(lightDial ? '#262a33' : '#f3f1e4', 0.5);
  const hand = (len: number, w: number, angle: number, z: number, mat: THREE.Material, tail = 0.15) => {
    const outline: [number, number][] = [
      [-w * 0.35, -len * tail],
      [w * 0.35, -len * tail],
      [w * 0.5, len * 0.62],
      [0, len],
      [-w * 0.5, len * 0.62],
    ];
    const sh = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.00035, bevelEnabled: false });
    return k.add(geo, mat, [0, 0, z], [0, 0, -angle], g);
  };
  const hourA = ((10 + 9 / 60) / 12) * Math.PI * 2;
  const minA = (9.5 / 60) * Math.PI * 2;
  const secA = (34 / 60) * Math.PI * 2;
  hand(R * 0.46, R * 0.11, hourA, zDial + 0.0004, handMat);
  hand(R * 0.38, R * 0.05, hourA, zDial + 0.0008, lume, 0);
  hand(R * 0.7, R * 0.08, minA, zDial + 0.0012, handMat);
  hand(R * 0.6, R * 0.035, minA, zDial + 0.0016, lume, 0);
  const secMat = shape === 'dive' || shape === 'chrono' ? k.plastic(rc.accent === '#ffffff' ? '#d93a2b' : rc.accent, 0.4) : handMat;
  hand(R * 0.76, R * 0.018, secA, zDial + 0.002, secMat, 0.25);
  k.cyl(R * 0.045, R * 0.045, 0.0012, handMat, [0, 0, zDial + 0.0018], [Math.PI / 2, 0, 0], 20, g);
  const crystal = k.cyl(R * 0.79, R * 0.79, 0.0012, k.glass('#ffffff', 0.12), [0, 0, zf + T * 0.1], [Math.PI / 2, 0, 0], 72, g);
  crystal.castShadow = false;
  if (c.cracked > 0.3) k.add(new THREE.CircleGeometry(R * 0.78, 48), crackOverlayMat(k, c.cracked), [0, 0, zf + T * 0.1 + 0.0008], [0, 0, 0], g);

  // crown (with guards on divers) and chronograph pushers
  k.part(k.cyl(R * 0.12, R * 0.12, R * 0.16, caseMat, [R * 1.03, 0, zb + T * 0.45], [0, 0, Math.PI / 2], 24, g));
  if (shape === 'dive') for (const s of [-1, 1]) k.box(R * 0.12, R * 0.1, T * 0.4, caseMat, [R * 0.98, s * R * 0.17, zb + T * 0.45], R * 0.03, [0, 0, 0], g);
  if (shape === 'chrono')
    for (const s of [-1, 1]) {
      const a = s * 0.62;
      k.part(k.cyl(R * 0.06, R * 0.06, R * 0.2, caseMat, [Math.cos(a) * R * 1.0, Math.sin(a) * R * 1.0, zb + T * 0.45], [0, 0, Math.PI / 2 + a], 16, g));
    }

  // lugs
  const strapW = R * 1.0;
  const lugL = R * 0.42;
  for (const sy of [-1, 1])
    for (const sx of [-1, 1]) k.box(R * 0.17, lugL, T * 0.42, caseMat, [sx * (strapW / 2 + R * 0.07), sy * (R * 0.86 + lugL / 2), zb + T * 0.3], R * 0.04, [-sy * 0.28, 0, 0], g);

  // strap path: from the top lugs, back over the "wrist" and round to the bottom lugs
  const zL = zb + T * 0.12;
  const yL = R * 0.86 + lugL * 0.9;
  const path = new THREE.CatmullRomCurve3(
    (
      [
        [yL, zL],
        [R * 1.62, zL - R * 0.55],
        [R * 1.62, zL - R * 1.55],
        [R * 1.05, zL - R * 2.3],
        [0, zL - R * 2.55],
        [-R * 1.05, zL - R * 2.3],
        [-R * 1.62, zL - R * 1.55],
        [-R * 1.62, zL - R * 0.55],
        [-yL, zL],
      ] as [number, number][]
    ).map(([y, z]) => new THREE.Vector3(0, y, z)),
    false,
    'centripetal',
  );
  if (strap === 'Steel Bracelet') bracelet(c, g, path, strapW, caseMat, trimMat);
  else {
    const isNato = strap === 'Nylon NATO';
    const mat = isNato ? k.fabric(c.r.pick(['#3f4a35', '#1f2a44', '#2a2a2a', '#5a2a2a']), 'canvas') : k.leather(c.r.pick(['#5a3a22', '#3a2416', '#151515']), 0.55);
    k.add(strapGeometry(path, strapW * (isNato ? 0.96 : 0.98), isNato ? 0.0018 : 0.0034, 72), mat, [0, 0, 0], [0, 0, 0], g);
    // buckle at the back of the loop
    const p = path.getPointAt(0.5);
    k.box(strapW * 1.12, R * 0.38, 0.0024, caseMat, [0, p.y, p.z - 0.0026], 0.0008, [0, 0, 0], g);
  }
}

/** Three-piece steel links instanced along the strap path; gold centre links on two-tone. */
function bracelet(c: BuildCtx, g: THREE.Group, path: THREE.Curve<THREE.Vector3>, width: number, outerMat: THREE.Material, centerMat: THREE.Material) {
  const { k } = c;
  const len = path.getLength();
  const pitch = width * 0.32;
  const n = Math.max(12, Math.floor(len / pitch));
  const thick = width * 0.17;
  const outer = new THREE.InstancedMesh(new RoundedBoxGeometry(width * 0.3, pitch * 0.9, thick, 2, thick * 0.35), outerMat, n * 2);
  const center = new THREE.InstancedMesh(new RoundedBoxGeometry(width * 0.36, pitch * 0.9, thick * 1.05, 2, thick * 0.4), centerMat, n);
  const x = new THREE.Vector3(1, 0, 0);
  const m = new THREE.Matrix4();
  const t3 = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const p = path.getPointAt(u);
    const tan = path.getTangentAt(u, t3).normalize();
    b.crossVectors(x, tan).normalize();
    // the clasp sits at the back of the loop: a longer, flatter centre piece
    m.makeBasis(x, tan, b).setPosition(p);
    center.setMatrixAt(i, m);
    for (const s of [-1, 1]) {
      const mm = m.clone();
      mm.multiply(new THREE.Matrix4().makeTranslation(s * width * 0.34, 0, -thick * 0.04));
      outer.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), mm);
    }
  }
  for (const im of [outer, center]) {
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    g.add(im);
  }
  const p = path.getPointAt(0.5);
  k.box(width * 1.02, width * 1.1, thick * 0.8, outerMat, [0, p.y, p.z - thick * 0.6], thick * 0.3, [0, 0, 0], g);
}

function bezelInsertMat(k: Kit, hex: string) {
  return k.memo(`bezel:${hex}`, () => {
    const t = cached(`bezel:${hex}`, () => {
      const res = 512;
      const [cv, g] = makeCanvas(res);
      g.fillStyle = hex;
      g.fillRect(0, 0, res, res);
      const fg = luminance(hex) > 0.6 ? '#111111' : '#eeeeea';
      g.translate(res / 2, res / 2);
      for (let i = 0; i < 60; i++) {
        g.save();
        g.rotate((i / 60) * Math.PI * 2);
        g.fillStyle = fg;
        if (i === 0) {
          g.beginPath();
          g.moveTo(0, -res * 0.4);
          g.lineTo(-res * 0.035, -res * 0.475);
          g.lineTo(res * 0.035, -res * 0.475);
          g.closePath();
          g.fill();
          g.fillStyle = '#f2f0dc';
          g.beginPath();
          g.arc(0, -res * 0.452, res * 0.011, 0, Math.PI * 2);
          g.fill();
        } else if (i % 10 === 0) {
          g.font = `700 ${res * 0.06}px Inter, Arial, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(i), 0, -res * 0.437);
        } else if (i % 5 === 0) g.fillRect(-res * 0.012, -res * 0.47, res * 0.024, res * 0.06);
        else if (i < 15) g.fillRect(-res * 0.004, -res * 0.47, res * 0.008, res * 0.035);
        g.restore();
      }
      const tex = new THREE.CanvasTexture(cv as HTMLCanvasElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    });
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.25, metalness: 0.15 });
  });
}

function analogDialMat(k: Kit, hex: string, brand: string, shape: string) {
  return k.memo(`dial2:${hex}:${brand}:${shape}:${k.knockoff}`, () => {
    const t = cached(`dial2:${hex}:${brand}:${shape}:${k.knockoff}`, () => {
      const res = 768;
      const C = res / 2;
      const [cv, g] = makeCanvas(res);
      // sunburst: radial gradient plus faint rays
      const grd = g.createRadialGradient(C, C, 4, C, C, C);
      grd.addColorStop(0, mixHex(hex, '#ffffff', 0.18));
      grd.addColorStop(0.7, hex);
      grd.addColorStop(1, mixHex(hex, '#000000', 0.32));
      g.fillStyle = grd;
      g.fillRect(0, 0, res, res);
      g.save();
      g.translate(C, C);
      for (let i = 0; i < 180; i++) {
        g.rotate((Math.PI * 2) / 180);
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
        g.fillRect(0, 0, C, 3);
      }
      g.restore();
      const light = luminance(hex) > 0.6;
      const ink = light ? '#1b1d22' : '#f2f0e6';
      const lumeC = light ? '#1b1d22' : '#f4f2dc';
      g.translate(C, C);
      // minute track
      for (let i = 0; i < 60; i++) {
        if (i % 5 === 0) continue;
        g.save();
        g.rotate((i / 60) * Math.PI * 2);
        g.fillStyle = ink;
        g.fillRect(-1.2, -C * 0.97, 2.4, C * 0.045);
        g.restore();
      }
      // hour markers
      for (let h = 0; h < 12; h++) {
        g.save();
        g.rotate((h / 12) * Math.PI * 2);
        const metal = light ? '#30343c' : '#d8dade';
        if (shape === 'field' && h % 3 === 0) {
          g.rotate(-(h / 12) * Math.PI * 2);
          const a = (h / 12) * Math.PI * 2;
          g.fillStyle = ink;
          g.font = `700 ${C * 0.2}px Inter, Arial, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(h === 0 ? 12 : h), Math.sin(a) * C * 0.74, -Math.cos(a) * C * 0.74);
        } else if (shape === 'dive' && h % 3 !== 0) {
          g.fillStyle = metal;
          g.beginPath();
          g.arc(0, -C * 0.8, C * 0.062, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = lumeC;
          g.beginPath();
          g.arc(0, -C * 0.8, C * 0.048, 0, Math.PI * 2);
          g.fill();
        } else if (h === 0 && shape !== 'dress') {
          g.fillStyle = metal;
          g.beginPath();
          g.moveTo(0, -C * 0.66);
          g.lineTo(-C * 0.09, -C * 0.9);
          g.lineTo(C * 0.09, -C * 0.9);
          g.closePath();
          g.fill();
        } else {
          const w = shape === 'dress' ? C * 0.028 : C * 0.06;
          g.fillStyle = metal;
          g.fillRect(-w / 2, -C * 0.9, w, C * (shape === 'dress' ? 0.16 : 0.2));
          if (shape !== 'dress') {
            g.fillStyle = lumeC;
            g.fillRect(-w * 0.3, -C * 0.88, w * 0.6, C * 0.16);
          }
        }
        g.restore();
      }
      // chronograph sub-dials
      if (shape === 'chrono') {
        for (const x of [-0.42, 0.42]) {
          g.fillStyle = mixHex(hex, light ? '#000000' : '#ffffff', 0.12);
          g.beginPath();
          g.arc(C * x, C * 0.1, C * 0.2, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = ink;
          g.lineWidth = 2;
          g.stroke();
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            g.fillStyle = ink;
            g.fillRect(C * x + Math.sin(a) * C * 0.16 - 1, C * 0.1 - Math.cos(a) * C * 0.16 - 1, 2.5, 2.5);
          }
        }
      }
      // date window at 3 o'clock
      if (shape === 'dive' || shape === 'field') {
        g.fillStyle = '#f7f6f2';
        g.fillRect(C * 0.5, -C * 0.075, C * 0.2, C * 0.15);
        g.strokeStyle = light ? '#555' : '#cfd2d6';
        g.lineWidth = 3;
        g.strokeRect(C * 0.5, -C * 0.075, C * 0.2, C * 0.15);
        g.fillStyle = '#111';
        g.font = `700 ${C * 0.11}px Inter, Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('17', C * 0.6, 0);
      }
      // brand and small print
      g.fillStyle = ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const name = k.knockoff ? brand.replace(/o/i, '0').replace(/a/i, 'e') : brand.toUpperCase();
      g.font = `800 ${Math.min(C * 0.13, (C * 0.9) / Math.max(4, name.length * 0.62))}px Inter, Arial, sans-serif`;
      g.fillText(name, 0, -C * 0.4);
      g.font = `500 ${C * 0.06}px Inter, Arial, sans-serif`;
      const fine = shape === 'dive' ? ['AUTOMATIC', '300m / 1000ft'] : shape === 'dress' ? ['SWISS MADE'] : shape === 'chrono' ? ['CHRONOGRAPH'] : ['AUTOMATIC'];
      fine.forEach((line, i) => g.fillText(line, 0, (shape === 'chrono' ? C * 0.48 : C * 0.36) + i * C * 0.09));
      const tex = new THREE.CanvasTexture(cv as HTMLCanvasElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    });
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.32, metalness: 0.25 });
  });
}

/** Transparent overlay with radiating cracks for a broken watch crystal. */
function crackOverlayMat(k: Kit, amount: number) {
  return k.memo(`crack:${Math.round(amount * 4)}:${k.seed % 5}`, () => {
    const t = cached(`crack:${Math.round(amount * 4)}:${k.seed % 5}`, () => {
      const res = 512;
      const [cv, g] = makeCanvas(res);
      let s = k.seed;
      const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
      const ox = res * (0.3 + rnd() * 0.4);
      const oy = res * (0.3 + rnd() * 0.4);
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 1.6;
      const n = Math.round(6 + amount * 10);
      for (let i = 0; i < n; i++) {
        let x = ox;
        let y = oy;
        let a = (i / n) * Math.PI * 2 + rnd() * 0.4;
        g.beginPath();
        g.moveTo(x, y);
        for (let j = 0; j < 8; j++) {
          a += (rnd() - 0.5) * 0.6;
          x += Math.cos(a) * res * 0.07;
          y += Math.sin(a) * res * 0.07;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(cv as HTMLCanvasElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    });
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
  });
}

export function drone(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const body = k.plastic(rc.primary, 0.45);
  k.box(W * 0.3, H * 0.45, D * 0.42, body, [0, H * 0.5, 0], 0.01);
  k.box(W * 0.24, H * 0.2, D * 0.3, k.plastic(DARK, 0.5), [0, H * 0.78, -D * 0.02], 0.008);
  // gimbal camera
  k.box(W * 0.06, H * 0.22, D * 0.06, k.plastic(DARK), [0, H * 0.25, D * 0.2], 0.003);
  k.sphere(W * 0.04, k.plastic(BLACK, 0.3), [0, H * 0.16, D * 0.22]);
  k.cyl(W * 0.025, W * 0.025, 0.004, k.glass('#0b1430', 0.95), [0, H * 0.16, D * 0.26], [Math.PI / 2, 0, 0]);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const ax = sx * W * 0.36;
      const az = sz * D * 0.36;
      k.box(Math.hypot(ax, az) * 0.8, H * 0.12, 0.012, body, [ax * 0.55, H * 0.55, az * 0.55], 0.004, [0, -Math.atan2(az, ax), 0]);
      k.cyl(0.012, 0.012, H * 0.22, k.plastic(DARK), [ax, H * 0.6, az]);
      const prop = k.part(k.group([ax, H * 0.73, az], [0, k.r.float(0, 3), 0]));
      for (const p of [0, Math.PI]) k.box(W * 0.2, 0.0015, 0.014, k.plastic('#2a2b2f', 0.4), [Math.cos(p) * W * 0.1, 0, Math.sin(p) * W * 0.1], 0.0006, [0.15, 0, 0], prop);
      k.part(k.cyl(0.004, 0.004, H * 0.1, k.plastic(DARK), [ax, H * 0.06, az]));
    }
  k.plane(W * 0.14, W * 0.035, k.decal(rc.label, { fg: '#ffffff' }), [0, H * 0.73 + 0.0005, D * 0.1], [-Math.PI / 2, 0, 0]);
}

export function keyboard(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const caseMat = k.plastic(mixHex(rc.primary, '#000000', 0.15), 0.5);
  k.box(W, H * 0.55, D, caseMat, [0, H * 0.27, 0], 0.004);
  const cols = rc.shape === 'full' ? 21 : rc.shape === 'compact' ? 15 : 17;
  const rows = rc.shape === 'compact' ? 5 : 6;
  const kw = (W * 0.96) / cols;
  const capA = k.plastic(rc.primary, 0.55);
  const capB = k.plastic(rc.secondary, 0.55);
  const capAcc = k.plastic(rc.accent, 0.5);
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      if (r === rows - 1 && i > 3 && i < 10) {
        if (i === 4) k.box(kw * 6 - 0.002, H * 0.32, kw * 0.86, capB, [(-cols / 2 + 7) * kw, H * 0.7, (-rows / 2 + r + 0.5) * kw], 0.0015);
        continue;
      }
      const mat = r === 0 && i === 0 ? capAcc : (i + r) % 7 === 0 || i > cols - 4 ? capB : capA;
      const key = k.box(kw * 0.86, H * 0.32, kw * 0.86, mat, [(-cols / 2 + i + 0.5) * kw, H * 0.7, (-rows / 2 + r + 0.5) * kw], 0.0015);
      key.scale.set(1, 1, 1);
      if (k.r.chance(0.2)) k.part(key);
    }
  }
  k.plane(W * 0.08, W * 0.02, k.decal(rc.label, { fg: '#cfd2d8' }), [W * 0.42, H * 0.551, -D * 0.47], [-Math.PI / 2, 0, 0]);
}

export function mouse(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const mat = k.plastic(rc.primary, 0.35);
  if (rc.shape === 'vertical') {
    k.sphere(W * 0.5, mat, [0, H * 0.55, 0], [1.1, 1.9, 1.8].map((v, i) => (v * [W, H, D][i]) / Math.max(W, H, D)) as Vec3);
    k.part(k.box(W * 0.3, H * 0.05, D * 0.25, k.plastic(rc.secondary, 0.4), [W * 0.2, H * 0.9, D * 0.2], 0.003, [0, 0, -1.1]));
    return;
  }
  k.sphere(0.5, mat, [0, H * 0.42, 0], [W, H * 0.95, D]);
  k.box(W * 0.012, H * 0.08, D * 0.35, k.plastic(DARK), [0, H * 0.86, D * 0.22], 0.0005, [-0.2, 0, 0]);
  k.part(k.cyl(W * 0.06, W * 0.06, W * 0.07, k.rubber('#2b2b2b'), [0, H * 0.88, D * 0.22], [0, 0, Math.PI / 2], 20));
  k.box(W * 0.98, H * 0.08, D * 0.96, k.plastic(DARK, 0.6), [0, H * 0.04, 0], 0.01);
  k.plane(W * 0.4, W * 0.1, k.decal(rc.label, { fg: mixHex(rc.primary, '#ffffff', 0.5) }), [0, H * 0.82, -D * 0.2], [-Math.PI / 2 + 0.35, 0, 0]);
}

export function consoleBox(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const main = k.plastic(rc.primary, 0.32);
  const sec = k.plastic(rc.secondary, 0.4);
  if (shape === 'tower') {
    // stands upright: W=length → height; display standing
    const Tw = H;
    const Th = W;
    const Td = D;
    k.box(Tw * 0.6, Th, Td * 0.92, sec, [0, Th / 2 + 0.01, 0], 0.012);
    for (const s of [-1, 1]) {
      const plate = k.extrude(
        k.smooth(
          [
            [-Td * 0.5, 0],
            [Td * 0.5, 0.02 * Th],
            [Td * 0.52, Th * 0.95],
            [0, Th * 1.04],
            [-Td * 0.52, Th * 0.92],
          ],
          40,
        ),
        0.006,
        main,
        [s * Tw * 0.33, 0.01, 0],
        [0, Math.PI / 2, 0],
        0.003,
      );
      plate.scale.set(1, 1, 1);
    }
    k.box(Tw * 0.9, 0.012, Td * 0.6, k.plastic(DARK), [0, 0.006, 0], 0.004);
    k.box(Tw * 0.62, Th * 0.012, 0.002, k.plastic('#3a8bff', 0.3), [0, Th * 0.94, Td * 0.46], 0.0005);
    k.part(k.box(Tw * 0.14, 0.004, 0.003, k.plastic(DARK), [0, Th * 0.25, Td * 0.465], 0.001));
    k.plane(Tw * 0.4, Tw * 0.1, k.decal(rc.label, { fg: mixHex(rc.primary, '#000000', 0.5) }), [Tw * 0.336, Th * 0.6, 0], [0, Math.PI / 2, Math.PI / 2]);
    return;
  }
  if (shape === 'hybrid' || shape === 'mini' || shape === 'cube' || shape === 'slim') {
    const h = shape === 'cube' ? H * 1.6 : H;
    k.box(W, h, D, main, [0, h / 2, 0], Math.min(h, W) * (shape === 'cube' ? 0.12 : 0.18));
    k.box(W * 0.98, h * 0.06, D * 0.98, sec, [0, h * 0.5, 0], h * 0.03);
    for (let i = 0; i < 12; i++) k.box(W * 0.012, h * 0.04, D * 0.4, k.plastic(DARK), [-W * 0.4 + i * W * 0.016, h + 0.0002, -D * 0.1], 0.001);
    k.part(k.cyl(h * 0.06, h * 0.06, 0.004, k.plastic('#d9dce1', 0.3), [W * 0.38, h * 0.62, D / 2 + 0.002], [Math.PI / 2, 0, 0], 20));
    k.box(W * 0.25, h * 0.04, 0.002, k.plastic(DARK), [-W * 0.15, h * 0.3, D / 2 + 0.0005], 0.001);
    k.sphere(h * 0.03, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 0.8 }), [W * 0.38, h * 0.35, D / 2 + 0.001]);
    k.plane(W * 0.3, W * 0.075, k.decal(rc.label, { fg: mixHex(rc.primary, luminance(rc.primary) > 0.5 ? '#000000' : '#ffffff', 0.5) }), [0, h + 0.0004, D * 0.2], [-Math.PI / 2, 0, 0]);
    return;
  }
  k.box(W, H, D, main, [0, H / 2, 0], H * 0.15);
}

export function controller(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const mat = k.plastic(rc.primary, 0.38);
  const sec = k.plastic(rc.secondary, 0.4);
  const retro = rc.shape === 'retro';
  if (retro) {
    k.box(W, H * 0.4, D * 0.5, mat, [0, H * 0.2, 0], H * 0.15);
    const dpad = k.part(k.group([-W * 0.28, H * 0.42, 0]));
    k.box(W * 0.16, 0.004, W * 0.05, k.plastic(DARK), [0, 0, 0], 0.001, [0, 0, 0], dpad);
    k.box(W * 0.05, 0.004, W * 0.16, k.plastic(DARK), [0, 0, 0], 0.001, [0, 0, 0], dpad);
    for (const [x, col] of [
      [0.22, '#c0262d'],
      [0.34, '#c0262d'],
    ] as const)
      k.part(k.cyl(W * 0.05, W * 0.05, 0.006, k.plastic(col, 0.3), [W * x, H * 0.42, -W * 0.02 + (x - 0.28) * 0.2]));
    k.plane(W * 0.24, W * 0.05, k.decal(rc.label, { fg: '#555' }), [0, H * 0.402, -D * 0.12], [-Math.PI / 2, 0, 0]);
    return;
  }
  // body: extruded outline (top view), with grips
  const out = k.smooth([
    [-W * 0.5, -D * 0.3],
    [-W * 0.42, D * 0.38],
    [-W * 0.18, D * 0.44],
    [0, D * 0.4],
    [W * 0.18, D * 0.44],
    [W * 0.42, D * 0.38],
    [W * 0.5, -D * 0.3],
    [W * 0.36, -D * 0.5],
    [W * 0.18, -D * 0.2],
    [0, -D * 0.18],
    [-W * 0.18, -D * 0.2],
    [-W * 0.36, -D * 0.5],
  ]);
  k.extrude(out, H * 0.42, mat, [0, H * 0.32, 0], [Math.PI / 2, 0, 0], 0.006);
  // sticks
  for (const [x, z] of [
    [-0.24, 0.12],
    [0.12, -0.08],
  ] as const) {
    k.cyl(W * 0.06, W * 0.07, H * 0.12, k.plastic(DARK), [W * x, H * 0.6, D * z]);
    k.part(k.cyl(W * 0.075, W * 0.07, H * 0.06, k.rubber('#202124'), [W * x, H * 0.7, D * z]));
  }
  // dpad + face buttons
  const dpad = k.part(k.group([-W * 0.12, H * 0.56, -D * 0.08]));
  k.box(W * 0.11, 0.004, W * 0.035, k.plastic(DARK), [0, 0, 0], 0.001, [0, 0, 0], dpad);
  k.box(W * 0.035, 0.004, W * 0.11, k.plastic(DARK), [0, 0, 0], 0.001, [0, 0, 0], dpad);
  const cols = ['#3bb273', '#e04b4b', '#3b7ae0', '#e0c23b'];
  [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ].forEach(([dx, dz], i) => k.part(k.cyl(W * 0.025, W * 0.025, 0.006, k.plastic(rc.shape === 'pro' ? DARK : cols[i], 0.3), [W * 0.26 + dx * W * 0.05, H * 0.57, D * 0.1 + dz * W * 0.05])));
  // bumpers & triggers
  for (const s of [-1, 1]) {
    k.box(W * 0.2, H * 0.12, D * 0.08, sec, [s * W * 0.3, H * 0.45, -D * 0.42], 0.006);
    k.box(W * 0.14, H * 0.26, D * 0.08, sec, [s * W * 0.31, H * 0.4, -D * 0.48], 0.008, [0.6, 0, 0]);
  }
  k.sphere(W * 0.035, new THREE.MeshStandardMaterial({ color: rc.accent, emissive: rc.accent, emissiveIntensity: 0.5 }), [0, H * 0.54, D * 0.05]);
  k.plane(W * 0.16, W * 0.04, k.decal(rc.label, { fg: mixHex(rc.primary, '#888888', 0.6) }), [0, H * 0.535, D * 0.2], [-Math.PI / 2, 0, 0]);
}

export function handheld(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const mat = k.plastic(rc.primary, 0.35);
  if (shape === 'retro') {
    k.box(H * 0.95, W * 0.62, D, mat, [0, W * 0.31, 0], 0.01, [0, 0, 0]);
    k.box(H * 0.7, W * 0.3, 0.002, k.plastic('#4b4f58', 0.4), [0, W * 0.42, D / 2 + 0.001], 0.006);
    k.plane(H * 0.45, W * 0.22, k.screen(c.screenOn ? 'game' : 'off', '#7fa65a', 1.3, c.cracked), [0, W * 0.42, D / 2 + 0.0025]);
    k.part(k.cyl(0.006, 0.006, 0.004, k.plastic('#a3214f', 0.3), [H * 0.25, W * 0.16, D / 2 + 0.002], [Math.PI / 2, 0, 0]));
    k.part(k.cyl(0.006, 0.006, 0.004, k.plastic('#a3214f', 0.3), [H * 0.33, W * 0.2, D / 2 + 0.002], [Math.PI / 2, 0, 0]));
    return;
  }
  // landscape hybrid / deck: screen center, grips at ends
  const screenW = W * (shape === 'deck' ? 0.55 : 0.62);
  k.box(screenW, H * 0.9, D * 0.55, k.plastic(DARK, 0.35), [0, H * 0.45, 0], 0.006);
  k.plane(screenW * 0.92, H * 0.78, k.screen(c.screenOn ? 'game' : 'off', rc.accent, (screenW * 0.92) / (H * 0.78), c.cracked), [0, H * 0.45, D * 0.28]);
  for (const s of [-1, 1]) {
    const gw = (W - screenW) / 2;
    const g = k.group([s * (screenW / 2 + gw / 2), H * 0.45, 0]);
    k.box(gw, H * 0.9, D * (shape === 'deck' ? 1 : 0.6), shape === 'deck' ? k.plastic(DARK, 0.45) : k.plastic(s < 0 ? rc.primary : rc.secondary, 0.35), [0, 0, 0], 0.012, [0, 0, 0], g);
    k.cyl(gw * 0.2, gw * 0.22, 0.006, k.rubber('#202124'), [0, s < 0 ? H * 0.15 : -H * 0.15, D * 0.32], [Math.PI / 2, 0, 0], 20, g);
    for (let i = 0; i < 4; i++)
      k.part(
        k.cyl(
          gw * 0.08,
          gw * 0.08,
          0.004,
          k.plastic(DARK),
          [Math.cos((i * Math.PI) / 2) * gw * 0.2, (s < 0 ? -1 : 1) * H * 0.17 + Math.sin((i * Math.PI) / 2) * gw * 0.2, D * 0.31],
          [Math.PI / 2, 0, 0],
          16,
          g,
        ),
      );
  }
  k.plane(W * 0.12, W * 0.03, k.decal(rc.label, { fg: '#bbbbbb' }), [0, H * 0.06, D * 0.28]);
}

/** Generic device family: meters, car audio, RC cars, mics, test gear, POS, generators. */
export function device(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const main = k.plastic(rc.primary, 0.45);
  const sec = k.plastic(rc.secondary, 0.5);
  const lbl = (y: number, z: number) => k.plane(Math.min(W, 0.3) * 0.4, Math.min(W, 0.3) * 0.1, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#222' : '#eee' }), [0, y, z]);
  switch (shape) {
    case 'meter': {
      k.box(W, H, D, k.rubber(rc.primary === '#111111' ? '#e8b923' : rc.primary, 0.7), [0, H / 2, 0], W * 0.18);
      k.box(W * 0.84, H * 0.86, D * 0.3, k.plastic(DARK), [0, H / 2, D * 0.25], W * 0.1);
      k.plane(W * 0.7, H * 0.28, k.screen('meter', rc.accent, 2.2, c.cracked), [0, H * 0.72, D * 0.41]);
      k.part(k.cyl(W * 0.25, W * 0.25, D * 0.15, k.plastic('#2c2d31'), [0, H * 0.38, D * 0.45], [Math.PI / 2, 0, 0], 32));
      for (const x of [-0.25, 0, 0.25]) k.cyl(W * 0.05, W * 0.05, 0.003, k.plastic(x === 0 ? '#c62d2d' : BLACK), [W * x, H * 0.12, D * 0.41], [Math.PI / 2, 0, 0], 16);
      return;
    }
    case 'sub': {
      k.box(W, H, D, k.fabric('#1d1d1f', 'felt'), [0, H / 2, 0], 0.01);
      const R = Math.min(W, H) * 0.42;
      k.cyl(R, R * 0.9, 0.03, k.rubber('#151515'), [0, H / 2, D / 2], [Math.PI / 2, 0, 0], 48);
      k.cyl(R * 0.8, R * 0.3, 0.05, k.plastic('#26272b', 0.6), [0, H / 2, D / 2 - 0.01], [Math.PI / 2, 0, 0], 48);
      k.sphere(R * 0.25, k.metal(rc.accent, 0.3), [0, H / 2, D / 2 - 0.005], [1, 1, 0.4]);
      lbl(H * 0.08, D / 2 + 0.001);
      return;
    }
    case 'carspeaker': {
      const R = Math.min(W, D) / 2;
      k.cyl(R, R, H * 0.2, k.plastic(DARK), [0, H * 0.1, 0], [0, 0, 0], 48);
      k.cyl(R * 0.85, R * 0.35, H * 0.6, k.plastic('#2a2b30', 0.6), [0, H * 0.45, 0], [0, 0, 0], 48);
      k.sphere(R * 0.25, k.metal(rc.accent, 0.3), [0, H * 0.72, 0], [1, 0.5, 1]);
      return;
    }
    case 'amp': {
      k.box(W, H, D, k.metal(rc.primary, 0.4), [0, H / 2, 0], 0.006);
      for (let i = 0; i < 10; i++) k.box(W * 0.9, H * 0.06, 0.004, k.metal(mixHex(rc.primary, '#000000', 0.2), 0.35), [0, H * (0.1 + i * 0.09), D / 2 + 0.002], 0.001);
      lbl(H * 0.5, D / 2 + 0.005);
      return;
    }
    case 'stereo': {
      k.box(W, H, D, k.metal('#2a2b30', 0.4), [0, H / 2, 0], 0.003);
      k.box(W * 0.98, H * 0.95, 0.008, k.plastic(BLACK, 0.3), [0, H / 2, D / 2], 0.004);
      k.plane(W * 0.55, H * 0.55, k.screen(c.screenOn ? 'ui' : 'off', rc.accent, (W * 0.55) / (H * 0.55), c.cracked), [0, H / 2, D / 2 + 0.0045]);
      k.part(k.cyl(H * 0.12, H * 0.12, 0.01, k.metal('#8a8d94', 0.3), [-W * 0.38, H * 0.5, D / 2 + 0.006], [Math.PI / 2, 0, 0], 24));
      return;
    }
    case 'rccar': {
      k.box(W * 0.8, H * 0.35, D * 0.55, main, [0, H * 0.55, 0], 0.01);
      k.box(W * 0.4, H * 0.25, D * 0.45, k.glass('#1a2232', 0.85), [-W * 0.05, H * 0.82, 0], 0.012);
      k.box(W * 0.12, 0.004, D * 0.7, sec, [W * 0.42, H * 0.85, 0], 0.002);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          k.cyl(H * 0.3, H * 0.3, D * 0.18, k.rubber('#1a1a1a', 0.9), [sx * W * 0.32, H * 0.3, sz * D * 0.42], [Math.PI / 2, 0, 0], 32);
          k.cyl(H * 0.17, H * 0.17, D * 0.19, k.metal(rc.accent, 0.35), [sx * W * 0.32, H * 0.3, sz * D * 0.42], [Math.PI / 2, 0, 0], 6);
        }
      k.plane(W * 0.2, W * 0.05, k.decal(rc.label, { fg: '#ffffff' }), [W * 0.1, H * 0.6, D * 0.276]);
      return;
    }
    case 'mic': {
      k.cyl(W * 0.42, W * 0.36, H * 0.55, k.metal('#2b2c30', 0.35), [0, H * 0.28, 0]);
      k.cyl(W * 0.5, W * 0.48, H * 0.4, k.metal('#c9ccd1', 0.25), [0, H * 0.75, 0]);
      for (let i = 0; i < 9; i++) k.torus(W * 0.49, 0.0009, k.metal('#e5e7ea', 0.2), [0, H * (0.6 + i * 0.035), 0], [Math.PI / 2, 0, 0]);
      k.sphere(W * 0.48, k.metal('#c9ccd1', 0.3), [0, H * 0.95, 0], [1, 0.4, 1]);
      lbl(H * 0.35, W * 0.42);
      return;
    }
    case 'scope':
    case 'psu':
    case 'solder': {
      k.box(W, H, D, k.plastic(rc.primary === '#111111' ? '#d7d9dd' : rc.primary, 0.5), [0, H / 2, 0], 0.008);
      k.box(W * 0.96, H * 0.92, 0.01, k.plastic('#2a2c31', 0.5), [0, H / 2, D / 2], 0.004);
      k.plane(W * 0.5, H * 0.6, k.screen(shape === 'scope' ? 'scope' : 'meter', rc.accent, (W * 0.5) / (H * 0.6), c.cracked), [-W * 0.18, H * 0.52, D / 2 + 0.006]);
      for (let i = 0; i < 6; i++)
        k.part(
          k.cyl(H * 0.05, H * 0.05, 0.012, k.plastic(i % 3 === 0 ? '#c62d2d' : '#1d1e22'), [W * (0.18 + (i % 2) * 0.14), H * (0.3 + Math.floor(i / 2) * 0.2), D / 2 + 0.008], [Math.PI / 2, 0, 0], 20),
        );
      lbl(H * 0.12, D / 2 + 0.006);
      return;
    }
    case 'printer':
    case 'scanner':
    case 'terminal':
    case 'drawer': {
      if (shape === 'scanner') {
        k.box(W * 0.35, H * 0.6, D * 0.3, main, [0, H * 0.3, 0], 0.01, [0.3, 0, 0]);
        k.box(W * 0.5, H * 0.3, D * 0.45, main, [0, H * 0.75, D * 0.1], 0.02);
        k.plane(W * 0.4, H * 0.08, new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff2a2a', emissiveIntensity: 0.8 }), [0, H * 0.75, D * 0.33]);
        return;
      }
      if (shape === 'drawer') {
        k.box(W, H, D, k.metal('#2b2c30', 0.45), [0, H / 2, 0], 0.004);
        k.box(W * 0.96, H * 0.7, 0.01, k.metal('#3a3c42', 0.4), [0, H * 0.45, D / 2], 0.003);
        k.box(W * 0.2, H * 0.06, 0.012, k.metal('#b9bcc2', 0.25), [0, H * 0.55, D / 2 + 0.006], 0.003);
        return;
      }
      k.box(W, H * 0.7, D, main, [0, H * 0.35, 0], 0.02);
      k.box(W * 0.8, H * 0.3, D * 0.6, sec, [0, H * 0.82, -D * 0.1], 0.02);
      if (shape === 'printer') {
        k.box(W * 0.6, 0.002, D * 0.3, k.printed('RECEIPT #10293   TOTAL $42.10', { bg: '#fbfbf7', fg: '#333', w: 512, h: 256, weight: 500 }), [0, H * 0.99, D * 0.15], 0.0005, [0.6, 0, 0]);
      } else {
        k.plane(W * 0.6, D * 0.4, k.screen(c.screenOn ? 'ui' : 'off', rc.accent, 1.4, c.cracked), [0, H * 0.71, D * 0.1], [-Math.PI / 2 + 0.3, 0, 0]);
      }
      lbl(H * 0.3, D / 2 + 0.001);
      return;
    }
    case 'generator':
    case 'powerstation': {
      if (shape === 'generator') {
        k.box(W * 0.9, H * 0.6, D * 0.8, k.plastic(rc.primary, 0.45), [0, H * 0.45, 0], 0.03);
        const frame = k.metal('#26272b', 0.4);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.012, 0.012, H, frame, [sx * W * 0.47, H / 2, sz * D * 0.42]);
        for (const sx of [-1, 1]) k.cyl(0.012, 0.012, D * 0.84, frame, [sx * W * 0.47, H, 0], [Math.PI / 2, 0, 0]);
        k.cyl(0.05, 0.05, 0.03, k.plastic(DARK), [-W * 0.2, H * 0.78, 0]);
        lbl(H * 0.45, D * 0.401);
        return;
      }
      k.box(W, H, D, k.plastic(rc.primary, 0.45), [0, H / 2, 0], 0.025);
      k.box(W * 0.98, H * 0.12, D * 0.98, k.plastic(DARK, 0.5), [0, H * 0.06, 0], 0.02);
      for (const s of [-1, 1]) k.box(W * 0.08, 0.025, D * 0.6, k.plastic(DARK), [s * W * 0.35, H + 0.012, 0], 0.01);
      k.box(W * 0.8, 0.02, 0.025, k.plastic(DARK), [0, H + 0.035, 0], 0.01);
      k.plane(W * 0.28, H * 0.16, k.screen(c.screenOn ? 'meter' : 'off', rc.accent, 1.8, c.cracked), [-W * 0.2, H * 0.68, D / 2 + 0.001]);
      for (let i = 0; i < 4; i++) k.box(W * 0.06, H * 0.08, 0.004, k.plastic('#2c2d31'), [W * (0.05 + i * 0.1), H * 0.4, D / 2 + 0.002], 0.003);
      lbl(H * 0.85, D / 2 + 0.002);
      return;
    }
    default: {
      k.box(W, H, D, main, [0, H / 2, 0], Math.min(W, H, D) * 0.1);
      lbl(H * 0.5, D / 2 + 0.001);
    }
  }
}
