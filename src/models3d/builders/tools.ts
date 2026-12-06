import * as THREE from 'three';
import { luminance, mixHex } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/*
 * Hand tools, lying on their side as in a catalogue shot: length along x, the head or
 * jaws toward +x. The "Finish" variant (Chrome / Black Oxide) is the steel; the
 * brand colour goes on grips and cases.
 */

type P = [number, number];

export function handtool(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const oxide = /Black Oxide/.test(item.name);
  const steel = oxide ? k.metal('#45484d', 0.38) : k.metal('#d6d9de', 0.16);
  const brand = luminance(rc.accent) > 0.85 ? '#c62d2d' : rc.accent;
  const comfort = /Comfort Grip/.test(item.name);
  const grip = k.rubber(brand, comfort ? 0.8 : 0.6);
  const black = k.rubber('#1d1e22', 0.8);
  const label = (w: number, pos: [number, number, number], rotZ = 0, fg = luminance(brand) > 0.55 ? '#141414' : '#ffffff') =>
    k.plane(w, w * 0.22, k.decal(rc.label.toUpperCase(), { fg }), pos, [-Math.PI / 2, 0, rotZ]);
  const L = W;
  void H;

  switch (rc.shape) {
    case 'hammer': {
      if (/Dead Blow/.test(item.model)) {
        // polyurethane-coated dead blow: cylindrical head, moulded handle
        const headL = Math.max(D, L * 0.4);
        const hr = 0.026;
        const hx = L / 2 - hr;
        k.cyl(hr, hr, headL, grip, [hx, hr, 0], [Math.PI / 2, 0, 0], 32);
        for (const s of [1, -1]) k.cyl(hr * 0.96, hr * 0.9, 0.012, black, [hx, hr, s * (headL / 2 + 0.006)], [Math.PI / 2, 0, 0], 32);
        k.box(L - hr * 2, 0.022, 0.03, grip, [(L - hr * 2) / 2 - L / 2, hr, 0], 0.01);
        k.box(L * 0.42, 0.026, 0.034, black, [-L / 2 + L * 0.21, hr, 0], 0.012);
        label(0.06, [hx, hr * 2 + 0.0006, 0], Math.PI / 2, '#ffffff');
        return;
      }
      // claw hammer
      const headL = Math.max(D, L * 0.38);
      const hw = 0.028;
      const hx = L / 2 - 0.02;
      const y = hw / 2;
      // eye block, neck and striking face (toward +z), claw (toward −z) curving back to the handle
      k.box(0.038, hw, 0.036, steel, [hx, y, 0.002], 0.005);
      k.cyl(0.0118, 0.0128, headL * 0.32, steel, [hx, y, 0.018 + headL * 0.16], [Math.PI / 2, 0, 0], 28);
      k.cyl(0.0142, 0.0148, 0.012, k.metal(oxide ? '#5a5d62' : '#e8eaee', 0.1), [hx, y, 0.018 + headL * 0.32 + 0.006], [Math.PI / 2, 0, 0], 32);
      const tipZ = -headL * 0.6;
      const claw: P[] = [
        [hx + 0.017, -0.012],
        [hx + 0.015, -0.03],
        [hx + 0.006, -0.05],
        [hx - 0.012, tipZ * 0.9],
        [hx - 0.03, tipZ],
        [hx - 0.026, tipZ * 0.86],
        [hx - 0.01, -0.045],
        [hx - 0.014, -0.024],
        [hx - 0.017, -0.012],
      ];
      // extrude in (x, −z): rotate so the depth stands up along y
      const clawShape = k.smooth(
        claw.map(([x, z]) => [x, -z] as P),
        48,
      );
      k.extrude(clawShape, hw * 0.86, steel, [0, y, 0], [-Math.PI / 2, 0, 0], 0.002);
      // the V-slot between the prongs
      k.box(0.004, hw * 0.3, headL * 0.22, k.metal('#2b2c30', 0.4), [hx - 0.018, hw * 0.93, tipZ * 0.86], 0.001, [0, -0.5, 0]);
      // handle: steel shank into a moulded grip with a flared end (lathe along −x)
      const len = L - 0.04;
      const prof = (pts: P[], mat: THREE.Material, x0: number) => {
        const m = k.lathe(pts, mat, [x0, y, 0], [0, 0, Math.PI / 2]);
        m.scale.x = 0.8; // oval section, flatter in height
        return m;
      };
      const shank = len * 0.38;
      prof(
        [
          [0.0001, 0],
          [0.0105, 0],
          [0.0095, shank * 0.5],
          [0.0105, shank],
          [0.0001, shank],
        ],
        steel,
        hx - 0.016,
      );
      const g0 = hx - 0.016 - shank;
      const gl = len - shank;
      prof(
        [
          [0.0001, 0],
          [0.0128, 0],
          [0.0124, gl * 0.2],
          [0.0138, gl * 0.6],
          [0.0146, gl * 0.86],
          [0.0158, gl * 0.95],
          [0.012, gl],
          [0.0001, gl],
        ],
        grip,
        g0,
      );
      k.cyl(0.0132, 0.0132, 0.012, black, [g0 - gl * 0.05, y, 0], [0, 0, Math.PI / 2], 24).scale.set(0.8, 1, 1);
      label(0.06, [g0 - gl * 0.45, y + 0.0118, 0], 0);
      return;
    }

    case 'pliers': {
      // locking pliers: fixed jaw + handle with the adjusting screw, curved release lever
      const t = 0.01;
      const y = t / 2 + 0.001;
      const piv = L * 0.16;
      const upper: P[] = [
        [L / 2, 0.003],
        [L / 2 - 0.012, 0.012],
        [piv + 0.03, 0.018],
        [piv, 0.017],
        [-L / 2 + 0.05, 0.024],
        [-L / 2 + 0.03, 0.019],
        [-L / 2 + 0.03, 0.009],
        [piv - 0.01, 0.004],
        [L / 2 - 0.02, 0.0],
      ];
      const lower: P[] = [
        [L / 2, -0.003],
        [L / 2 - 0.016, -0.0005],
        [piv + 0.02, -0.004],
        [piv - 0.02, -0.01],
        [-L / 2 + 0.07, -0.03],
        [-L / 2 + 0.07, -0.042],
        [piv - 0.03, -0.022],
        [piv + 0.015, -0.016],
        [L / 2 - 0.012, -0.012],
      ];
      for (const [shape, dy] of [
        [upper, 0],
        [lower, -0.0015],
      ] as const) {
        k.extrude(
          shape.map(([x, z]) => [x, -z] as P),
          t,
          steel,
          [0, y + dy, 0],
          [-Math.PI / 2, 0, 0],
          0.0012,
        );
      }
      // jaw teeth
      for (let i = 0; i < 7; i++) k.box(0.0015, t * 0.8, 0.004, k.metal('#8f9298', 0.4), [L / 2 - 0.006 - i * 0.004, y, 0], 0.0003);
      // rivets
      for (const [x, z] of [
        [piv, -0.002],
        [piv - 0.03, -0.012],
        [L * -0.1, 0.012],
      ] as const)
        k.cyl(0.003, 0.003, t * 1.3, k.metal('#e0e2e6', 0.2), [x, y, z], [0, 0, 0], 16);
      // adjusting screw + knurled knob at the end of the fixed handle
      k.cyl(0.0035, 0.0035, 0.03, k.metal('#bfc2c7', 0.3), [-L / 2 + 0.02, y, 0.015], [0, 0, Math.PI / 2], 12);
      k.cyl(0.0065, 0.0065, 0.016, k.metal('#8f9298', 0.45), [-L / 2 + 0.006, y, 0.015], [0, 0, Math.PI / 2], 16);
      if (comfort) {
        k.box(L * 0.42, t * 1.25, 0.017, grip, [-L * 0.24, y, 0.017], 0.004, [0, -0.03, 0]);
        k.box(L * 0.32, t * 1.25, 0.014, grip, [-L * 0.2, y - 0.0015, -0.027], 0.004, [0, 0.08, 0]);
      } else {
        // a coloured release lever tip
        k.box(0.03, t * 0.9, 0.012, grip, [-L / 2 + 0.085, y - 0.0015, -0.036], 0.004, [0, 0.1, 0]);
      }
      label(0.04, [-L * 0.15, y + t / 2 + 0.002, 0.016], -0.06, comfort ? '#ffffff' : '#1b1b1b');
      return;
    }

    case 'screwdriver': {
      // a set: four drivers of different sizes laid side by side
      const n = /Set/.test(item.model) ? 4 : 1;
      for (let i = 0; i < n; i++) {
        const scale = 1 - i * 0.12;
        const len = L * scale;
        const z = n > 1 ? (i - (n - 1) / 2) * 0.036 : 0;
        const hr = 0.0145 * (1 - i * 0.08);
        const hl = len * 0.42;
        const x0 = -L / 2;
        const y = hr;
        const phillips = i % 2 === 1;
        // handle: lathe with a rubber band and a flat-sided end
        k.lathe(
          [
            [0.0001, 0],
            [hr * 0.92, 0],
            [hr, hl * 0.08],
            [hr * 1.02, hl * 0.6],
            [hr * 0.86, hl * 0.92],
            [hr * 0.55, hl],
            [0.0001, hl],
          ],
          i % 2 ? black : grip,
          [x0, y, z],
          [0, 0, -Math.PI / 2],
        );
        k.cyl(hr * 1.03, hr * 1.03, hl * 0.35, i % 2 ? grip : black, [x0 + hl * 0.42, y, z], [0, 0, Math.PI / 2], 6);
        const sl = len - hl;
        const sr = 0.0032 * (1 - i * 0.1);
        k.cyl(sr, sr, sl * 0.94, steel, [x0 + hl + sl * 0.47, y, z], [0, 0, Math.PI / 2], 12);
        // tip
        if (phillips) k.cyl(0.0001, sr, sl * 0.06, steel, [x0 + hl + sl * 0.97, y, z], [0, 0, -Math.PI / 2], 4);
        else k.box(sl * 0.06, sr * 0.6, sr * 2.2, steel, [x0 + hl + sl * 0.97, y, z], 0.0003);
        if (i === 0) label(0.04, [x0 + hl * 0.42, y + hr * 1.04, z], 0, '#ffffff');
      }
      return;
    }

    case 'toolcase': {
      const caseHex = brand;
      const shell = k.plastic(caseHex, 0.42);
      const lid = k.plastic(mixHex(caseHex, '#000000', 0.18), 0.38);
      k.box(W, D * 0.55, D, shell, [0, (D * 0.55) / 2, 0], 0.012);
      // clear window lid showing the tools
      k.box(W * 0.96, 0.006, D * 0.92, k.glass('#ffffff', 0.22), [0, D * 0.55 + 0.003, 0], 0.003);
      k.box(W, 0.012, D, lid, [0, D * 0.55 - 0.002, 0], 0.006);
      // tray contents: wrenches or sockets
      const sockets = /Socket/.test(item.model);
      const tray = k.plastic('#1d1e22', 0.6);
      k.box(W * 0.94, 0.004, D * 0.88, tray, [0, D * 0.55 - 0.004, 0], 0.002);
      if (sockets) {
        for (let i = 0; i < 12; i++) {
          const r = 0.005 + i * 0.0004;
          k.cyl(r, r, 0.022, steel, [-W * 0.42 + i * W * 0.074, D * 0.55 - 0.012, -D * 0.22], [0, 0, 0], 6);
          k.cyl(r * 0.6, r * 0.6, 0.0225, k.metal('#2b2c30', 0.4), [-W * 0.42 + i * W * 0.074, D * 0.55 - 0.012, -D * 0.22], [0, 0, 0], 6);
        }
        k.box(W * 0.12, 0.012, D * 0.3, steel, [W * 0.25, D * 0.55 - 0.01, D * 0.15], 0.004);
        k.cyl(0.012, 0.012, 0.014, steel, [W * 0.36, D * 0.55 - 0.01, D * 0.15], [0, 0, 0], 20);
      } else {
        for (let i = 0; i < 6; i++) {
          const len = W * (0.5 + i * 0.07);
          k.box(len, 0.005, 0.008 + i * 0.001, steel, [-W * 0.44 + len / 2, D * 0.55 - 0.009, -D * 0.32 + i * D * 0.12], 0.002);
          k.cyl(0.007 + i * 0.0008, 0.007 + i * 0.0008, 0.005, steel, [-W * 0.44 + len, D * 0.55 - 0.009, -D * 0.32 + i * D * 0.12], [0, 0, 0], 20);
        }
      }
      // latches, handle, label
      for (const s of [-1, 1]) k.box(W * 0.06, 0.02, 0.012, k.metal('#c9ccd1', 0.3), [s * W * 0.3, D * 0.42, D / 2 + 0.004], 0.002);
      k.box(W * 0.3, 0.014, 0.018, black, [0, D * 0.32, D / 2 + 0.012], 0.006);
      k.plane(W * 0.22, W * 0.05, k.decal(rc.label.toUpperCase(), { fg: '#ffffff' }), [-W * 0.3, D * 0.2, D / 2 + 0.0008]);
      return;
    }

    default: {
      const y0 = 0.004;
      if (/Adjustable/.test(item.model)) {
        // adjustable wrench: tapered handle with a hang hole, head with fixed + sliding jaw and worm
        const t = 0.009;
        const handle: P[] = [
          [-L / 2 + 0.012, -0.008],
          [L * 0.18, -0.011],
          [L * 0.18, 0.011],
          [-L / 2 + 0.012, 0.008],
        ];
        k.extrude(k.smooth(handle.map(([x, z]) => [x, -z] as P).concat([[-L / 2, 0]]), 40), t, steel, [0, y0 + t / 2, 0], [-Math.PI / 2, 0, 0], 0.0015);
        // head: a rounded jaw block with a C-shaped opening facing +z, worm screw below the jaw
        const hc: P = [L / 2 - 0.03, 0.002];
        const hr = 0.03;
        const open = (78 * Math.PI) / 180; // jaw opening direction (from +x toward +z)
        const halfW = 0.0105;
        const depth = 0.026;
        const head: P[] = [];
        const aEdge = Math.asin(halfW / hr);
        for (let i = 0; i <= 40; i++) {
          const a = open + aEdge + (i / 40) * (Math.PI * 2 - aEdge * 2);
          head.push([hc[0] + Math.cos(a) * hr, hc[1] + Math.sin(a) * hr]);
        }
        // notch walls
        const dirx = Math.cos(open);
        const dirz = Math.sin(open);
        const px = -dirz;
        const pz = dirx;
        const inner = hr - depth;
        head.push([hc[0] + dirx * inner - px * halfW, hc[1] + dirz * inner - pz * halfW]);
        head.push([hc[0] + dirx * inner + px * halfW, hc[1] + dirz * inner + pz * halfW]);
        // neck into the handle
        const headPts = head.concat([]);
        k.extrude(
          headPts.map(([x, z]) => [x, -z] as P),
          t * 1.3,
          steel,
          [0, y0 + t * 0.65, 0],
          [-Math.PI / 2, 0, 0],
          0.0015,
        );
        k.box(0.05, t * 1.15, 0.03, steel, [L / 2 - 0.07, y0 + t * 0.6, -0.004], 0.006, [0, 0.12, 0]);
        // worm screw (knurled) under the sliding jaw
        k.cyl(0.0058, 0.0058, 0.016, k.metal('#8f9298', 0.45), [hc[0] - 0.012, y0 + t * 0.65, hc[1] + 0.004], [0, 0, Math.PI / 2 - open], 16);
        // hang hole
        k.cyl(0.0042, 0.0042, t * 1.5, k.plastic('#f4f5f7', 0.9), [-L / 2 + 0.013, y0 + t / 2, 0], [0, 0, 0], 20);
        if (comfort) k.box(L * 0.45, t * 1.35, 0.024, grip, [-L * 0.16, y0 + t / 2, 0], 0.006);
        label(0.04, [-L * 0.05, y0 + t * (comfort ? 1.2 : 1.0) + 0.001, 0], 0, comfort ? '#ffffff' : '#2a2a2a');
        return;
      }
      if (/Torque/.test(item.model)) {
        // click torque wrench: long round body, knurled grip, scale window, ratchet head
        const r = 0.012;
        const y = r + 0.001;
        k.cyl(r, r * 0.9, L * 0.7, steel, [-L * 0.05, y, 0], [0, 0, Math.PI / 2], 24);
        k.cyl(r * 1.15, r * 1.15, L * 0.28, comfort ? grip : k.metal('#5a5d62', 0.55), [-L * 0.36, y, 0], [0, 0, Math.PI / 2], 24);
        k.cyl(r * 1.2, r * 1.2, 0.012, black, [-L / 2 + 0.006, y, 0], [0, 0, Math.PI / 2], 24);
        k.box(0.05, 0.002, 0.008, k.plastic('#f4f1e6', 0.4), [-L * 0.12, y * 2 - 0.0005, 0], 0.001);
        k.cyl(0.016, 0.016, 0.014, steel, [L / 2 - 0.016, 0.008, 0], [0, 0, 0], 32);
        k.box(0.022, 0.014, 0.02, steel, [L / 2 - 0.036, 0.008, 0], 0.004);
        k.cyl(0.006, 0.006, 0.01, k.metal('#2b2c30', 0.4), [L / 2 - 0.016, 0.016, 0], [0, 0, 0], 4);
        label(0.04, [L * 0.12, y * 2 + 0.0002, 0], 0, '#2a2a2a');
        return;
      }
      // combination wrench: open end + offset box end
      const t = 0.0065;
      k.box(L * 0.72, t, 0.014, steel, [0, y0 + t / 2, 0], 0.003);
      k.torus(0.011, 0.0042, steel, [-L * 0.4, y0 + t / 2, 0], [Math.PI / 2, 0, 0]);
      const jaw: P[] = [
        [-0.016, -0.016],
        [0.016, -0.016],
        [0.019, 0.012],
        [0.009, 0.02],
        [0.0065, 0.004],
        [-0.0065, 0.004],
        [-0.009, 0.02],
        [-0.019, 0.012],
      ];
      k.extrude(k.smooth(jaw, 32), t, steel, [L * 0.4, y0 + t / 2, 0], [-Math.PI / 2, 0, -Math.PI / 2], 0.001);
      label(0.035, [0, y0 + t + 0.0005, 0], 0, '#2a2a2a');
    }
  }
}
