import * as THREE from 'three';
import type { Vec3 } from '../kit';
import { cached, makeCanvas, woodTexture } from '../kit';
import { mixHex, luminance } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/* Instruments, tools, auto parts and sporting goods. */

/** Body finish painted in shape coordinates (metres), mapped onto the extrude caps. */
function guitarFinish(finish: string, acoustic: boolean, bodyW: number, bodyL: number, seed: number): THREE.Texture {
  const key = `gfinish:${finish}:${acoustic}:${Math.round(bodyW * 1000)}:${Math.round(bodyL * 1000)}:${seed % 3}`;
  return cached(key, () => {
    const res = 512;
    const cw = res;
    const ch = Math.round((res * bodyL) / bodyW);
    const [cv, g] = makeCanvas(cw, ch);
    const woodHex = finish === 'Mahogany' ? '#6b3a22' : acoustic ? '#d9ae74' : '#c99a62';
    const solid: Record<string, string> = { Black: '#121214', 'Olympic White': '#efe9d8', Seafoam: '#8fd1bb', 'Sky Blue': '#8cc4e8', Cherry: '#9a1f1c' };
    if (finish === 'Natural' || finish === 'Mahogany' || finish === 'Sunburst') {
      const wood = woodTexture(woodHex, seed, 0).image as CanvasImageSource;
      for (let y = 0; y < ch; y += cw) g.drawImage(wood, 0, y, cw, cw);
    } else {
      g.fillStyle = solid[finish] ?? '#8a2622';
      g.fillRect(0, 0, cw, ch);
    }
    const cx = cw / 2;
    const cy = ch * 0.55;
    const R = Math.max(cw, ch) * 0.62;
    const grd = g.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
    if (finish === 'Sunburst') {
      grd.addColorStop(0, 'rgba(240,170,60,0.35)');
      grd.addColorStop(0.45, 'rgba(200,90,20,0.45)');
      grd.addColorStop(0.7, 'rgba(90,25,8,0.85)');
      grd.addColorStop(1, 'rgba(25,8,4,1)');
    } else if (finish === 'Cherry') {
      grd.addColorStop(0, 'rgba(255,90,70,0.15)');
      grd.addColorStop(0.7, 'rgba(60,0,0,0.25)');
      grd.addColorStop(1, 'rgba(30,0,0,0.6)');
    } else {
      grd.addColorStop(0, 'rgba(255,255,255,0.04)');
      grd.addColorStop(0.75, 'rgba(0,0,0,0.04)');
      grd.addColorStop(1, 'rgba(0,0,0,0.22)');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, cw, ch);
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    // caps carry shape coordinates: x ∈ [−W/2, W/2], y ∈ [−L/2, L/2]
    t.repeat.set(1 / bodyW, 1 / bodyL);
    t.offset.set(0.5, 0.5);
    return t;
  });
}

function fHole(): THREE.Texture {
  return cached('fhole', () => {
    const [cv, g] = makeCanvas(64, 192);
    g.clearRect(0, 0, 64, 192);
    g.fillStyle = '#0b0705';
    g.beginPath();
    g.arc(40, 22, 9, 0, Math.PI * 2);
    g.arc(24, 170, 9, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#0b0705';
    g.beginPath();
    g.moveTo(40, 26);
    g.bezierCurveTo(14, 70, 52, 120, 24, 166);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(16, 92);
    g.lineTo(46, 100);
    g.stroke();
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

export function guitar(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const shape = rc.shape;
  const acoustic = shape === 'acoustic';
  const hollow = shape === 'hollow';
  const bass = shape === 'bass';
  const finishName = item.variant.find(([n]) => n === 'Finish')?.[1] ?? 'Sunburst';
  // built body toward −z, then turned so the body faces the camera
  const G = k.group([0, 0, 0], [0, Math.PI, 0]);
  const L = H;
  const bodyL = L * (bass ? 0.4 : acoustic ? 0.48 : 0.42);
  const bodyW = W;
  const T = acoustic || hollow ? Math.min(D, acoustic ? 0.11 : 0.055) : Math.min(D, 0.045);
  const finishTex = guitarFinish(finishName, acoustic, bodyW, bodyL, rc.seed);
  const finish = new THREE.MeshPhysicalMaterial({ map: finishTex, roughness: 0.35, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.22, envMapIntensity: 0.6 });
  const side = new THREE.MeshPhysicalMaterial({
    color: finishName === 'Sunburst' || finishName === 'Cherry' ? '#2a0f06' : acoustic ? '#7a4a28' : '#ffffff',
    map: finishName === 'Sunburst' || finishName === 'Cherry' || acoustic ? null : finishTex,
    roughness: 0.35,
    clearcoat: 0.5,
    envMapIntensity: 0.6,
  });
  const maple = k.wood('#d9b27a', 0.45);
  const mahog = k.wood('#7a4426', 0.5);
  const board = k.wood('#3a2416', 0.5);
  const chrome = k.metal('#d9dbe0', 0.18);
  const outline: [number, number][] =
    acoustic || hollow
      ? k.smooth(
          [
            [0, -bodyL * 0.5],
            [bodyW * 0.5, -bodyL * 0.3],
            [bodyW * 0.42, 0],
            [bodyW * 0.33, bodyL * 0.2],
            [bodyW * 0.38, bodyL * 0.42],
            [0, bodyL * 0.5],
            [-bodyW * 0.38, bodyL * 0.42],
            [-bodyW * 0.33, bodyL * 0.2],
            [-bodyW * 0.42, 0],
            [-bodyW * 0.5, -bodyL * 0.3],
          ],
          96,
        )
      : shape === 'singlecut'
        ? k.smooth(
            [
              [0, -bodyL * 0.5],
              [bodyW * 0.48, -bodyL * 0.3],
              [bodyW * 0.45, bodyL * 0.05],
              [bodyW * 0.3, bodyL * 0.42],
              [bodyW * 0.08, bodyL * 0.5],
              [-bodyW * 0.3, bodyL * 0.38],
              [-bodyW * 0.4, bodyL * 0.05],
              [-bodyW * 0.48, -bodyL * 0.3],
            ],
            96,
          )
        : k.smooth(
            [
              [0, -bodyL * 0.5],
              [bodyW * 0.48, -bodyL * 0.32],
              [bodyW * 0.4, bodyL * 0.02],
              [bodyW * 0.45, bodyL * 0.38],
              [bodyW * 0.3, bodyL * 0.48],
              [bodyW * 0.14, bodyL * 0.22],
              [-bodyW * 0.14, bodyL * 0.25],
              [-bodyW * 0.32, bodyL * (shape === 'offset' ? 0.44 : 0.5)],
              [-bodyW * 0.42, bodyL * 0.35],
              [-bodyW * 0.4, 0],
              [-bodyW * 0.48, -bodyL * 0.32],
            ],
            96,
          );
  const bodyZ = -L / 2 + bodyL / 2;
  // shape y → world +z (horns and upper bout toward the neck)
  const holeY = bodyL * 0.2;
  const holes = acoustic
    ? [
        k.smooth(
          Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2) * bodyW * 0.13, Math.sin((i / 16) * Math.PI * 2) * bodyW * 0.13 + holeY] as [number, number]),
          48,
        ),
      ]
    : [];
  const body = k.extrude(outline, T, finish, [0, T / 2 + 0.002, bodyZ], [Math.PI / 2, 0, 0], 0.004, G, holes);
  body.material = [finish, side];
  const top = T + 0.004;
  if (acoustic || hollow)
    k.tube(
      outline.map(([x, y]) => [x, top - 0.001, bodyZ + y] as Vec3),
      0.0022,
      k.plastic('#f1e8d2', 0.35),
      true,
      G,
    );

  let bridgeZ: number;
  if (acoustic) {
    k.cyl(bodyW * 0.13, bodyW * 0.13, T * 0.9, k.plastic('#0b0806', 0.9), [0, T * 0.5, bodyZ + holeY], [0, 0, 0], 40, G);
    for (const [rr, col] of [
      [0.155, '#1a1a1a'],
      [0.168, '#e9dfc8'],
      [0.18, '#1a1a1a'],
    ] as const)
      k.torus(bodyW * rr, 0.0018, k.plastic(col, 0.35), [0, top, bodyZ + holeY], [Math.PI / 2, 0, 0], Math.PI * 2, G);
    // tortoiseshell pickguard beside the soundhole
    const guard = k.smooth(
      [
        [bodyW * 0.17, bodyL * 0.08],
        [bodyW * 0.33, bodyL * 0.02],
        [bodyW * 0.3, bodyL * 0.2],
        [bodyW * 0.16, bodyL * 0.28],
      ],
      40,
    );
    k.extrude(guard, 0.0012, k.plastic('#3b1d10', 0.3, { clearcoat: 1 }), [0, top + 0.0002, bodyZ], [Math.PI / 2, 0, 0], 0, G);
    bridgeZ = bodyZ - bodyL * 0.22;
    k.box(bodyW * 0.34, 0.006, 0.03, k.wood('#2a1a10', 0.4), [0, top + 0.003, bridgeZ], 0.003, [0, 0, 0], G);
    k.box(bodyW * 0.18, 0.004, 0.003, k.plastic('#f2ecdc', 0.3), [0, top + 0.007, bridgeZ + 0.006], 0.001, [0, 0, 0], G);
    for (let i = 0; i < 6; i++) k.cyl(0.0022, 0.0022, 0.004, k.plastic('#f2ecdc', 0.4), [(-2.5 + i) * 0.0105, top + 0.007, bridgeZ - 0.006], [0, 0, 0], 10, G);
  } else {
    if (hollow) {
      for (const s of [1, -1])
        k.plane(
          bodyW * 0.09,
          bodyL * 0.32,
          new THREE.MeshStandardMaterial({ map: fHole(), transparent: true, depthWrite: false, roughness: 0.6 }),
          [s * bodyW * 0.27, top + 0.0004, bodyZ - bodyL * 0.04],
          [-Math.PI / 2, 0, s > 0 ? 0 : Math.PI],
          G,
        );
    }
    if (shape === 'electric' || shape === 'offset' || bass) {
      const pg = luminance(rc.primary) > 0.6 && finishName !== 'Natural' ? '#18181a' : finishName === 'Sunburst' ? '#2a1a12' : '#f4f1ea';
      k.extrude(
        outline.map(([x, y]) => [x * 0.62 - bodyW * 0.06, y * 0.66 + bodyL * 0.08] as [number, number]),
        0.0018,
        k.plastic(pg, 0.3, { clearcoat: 0.6 }),
        [0, top + 0.0006, bodyZ],
        [Math.PI / 2, 0, 0],
        0.0004,
        G,
      );
    } else {
      // raised pickguard on singlecuts/hollowbodies
      k.extrude(
        k.smooth(
          [
            [bodyW * 0.1, -bodyL * 0.05],
            [bodyW * 0.36, bodyL * 0.05],
            [bodyW * 0.3, bodyL * 0.36],
            [bodyW * 0.12, bodyL * 0.3],
          ],
          40,
        ),
        0.0016,
        k.plastic('#1a1210', 0.3, { clearcoat: 1 }),
        [0, top + 0.006, bodyZ],
        [Math.PI / 2, 0, 0],
        0.0003,
        G,
      );
    }
    // pickups
    const humbucker = shape === 'singlecut' || hollow;
    const pickups = bass ? 2 : humbucker ? 2 : 3;
    for (let i = 0; i < pickups; i++) {
      const z = bodyZ + bodyL * (0.12 - i * (humbucker ? 0.2 : 0.13));
      if (humbucker) {
        k.box(bodyW * 0.26, 0.004, 0.05, k.plastic('#1b1b1d', 0.4), [0, top + 0.002, z], 0.004, [0, 0, 0], G);
        for (const zz of [-0.011, 0.011]) k.box(bodyW * 0.22, 0.009, 0.019, chrome, [0, top + 0.006, z + zz], 0.003, [0, 0, 0], G);
      } else {
        k.box(
          bodyW * (bass ? 0.18 : 0.22),
          0.008,
          bass ? 0.026 : 0.019,
          k.plastic(luminance(rc.primary) > 0.6 ? '#1b1b1d' : '#f2efe6', 0.4),
          [i === 1 && bass ? bodyW * 0.03 : 0, top + 0.005, z],
          0.004,
          [0, i === 2 ? -0.22 : 0, 0],
          G,
        );
      }
      for (let p = 0; p < (bass ? 4 : 6); p++)
        k.cyl(0.0021, 0.0021, 0.002, chrome, [(-(bass ? 1.5 : 2.5) + p) * bodyW * (bass ? 0.04 : 0.03), top + (humbucker ? 0.011 : 0.0095), z], [0, 0, 0], 10, G);
    }
    // knobs + switch + jack
    for (let i = 0; i < (humbucker ? 4 : 3); i++) {
      const kx = bodyW * (humbucker ? (i % 2 ? 0.34 : 0.22) : 0.27 + i * 0.03);
      const kz = bodyZ - bodyL * (humbucker ? 0.12 + Math.floor(i / 2) * 0.12 : 0.13 + i * 0.09);
      k.part(k.cyl(0.0095, 0.0105, 0.014, k.plastic(humbucker ? '#d6a43a' : '#f2efe6', 0.3, { clearcoat: 0.6 }), [kx, top + 0.007, kz], [0, 0, 0], 24, G));
    }
    k.part(k.cyl(0.0022, 0.0022, 0.016, chrome, [bodyW * (humbucker ? -0.3 : 0.18), top + 0.008, bodyZ + bodyL * (humbucker ? 0.3 : -0.02)], [0, 0, humbucker ? 0 : -0.5], 8, G));
    // bridge: wrap/tune-o-matic or vintage trem plate
    bridgeZ = bodyZ - bodyL * 0.3;
    if (humbucker) {
      k.box(bodyW * 0.3, 0.008, 0.012, chrome, [0, top + 0.004, bridgeZ + 0.01], 0.003, [0, 0, 0], G);
      k.box(bodyW * 0.3, 0.007, 0.012, chrome, [0, top + 0.0035, bridgeZ - 0.025], 0.003, [0, 0, 0], G);
    } else {
      k.box(bodyW * (bass ? 0.3 : 0.27), 0.004, 0.06, chrome, [0, top + 0.002, bridgeZ], 0.003, [0, 0, 0], G);
      for (let i = 0; i < (bass ? 4 : 6); i++) k.box(bodyW * 0.03, 0.006, 0.01, chrome, [(-(bass ? 1.5 : 2.5) + i) * bodyW * (bass ? 0.06 : 0.04), top + 0.006, bridgeZ + 0.012], 0.001, [0, 0, 0], G);
    }
  }
  // strap buttons
  for (const z of [bodyZ - bodyL * 0.5 - 0.004, bodyZ + bodyL * 0.3]) k.cyl(0.004, 0.004, 0.008, chrome, [z > bodyZ ? bodyW * 0.42 : 0, T / 2, z], [Math.PI / 2, 0, 0], 12, G);

  // neck
  const headL = L * 0.15;
  const neckStart = bodyZ + bodyL * (acoustic ? 0.44 : 0.36);
  const neckEnd = L / 2 - headL;
  const neckL = neckEnd - neckStart;
  const neckW0 = bass ? 0.06 : 0.056;
  const neckW1 = bass ? 0.042 : 0.045;
  const nMat = acoustic || shape === 'singlecut' || hollow ? mahog : maple;
  const neckShape: [number, number][] = [
    [-neckW0 / 2, 0],
    [neckW0 / 2, 0],
    [neckW1 / 2, neckL],
    [-neckW1 / 2, neckL],
  ];
  k.extrude(neckShape, 0.02, nMat, [0, top + 0.006, neckStart], [Math.PI / 2, 0, 0], 0.003, G);
  const fb = shape === 'electric' || shape === 'offset' ? board : k.wood('#2b1a10', 0.45);
  k.extrude(
    neckShape.map(([x, y]) => [x * 0.98, y] as [number, number]),
    0.004,
    fb,
    [0, top + 0.018, neckStart],
    [Math.PI / 2, 0, 0],
    0.0005,
    G,
  );
  const fretTop = top + 0.0205;
  const scale = (neckEnd - bridgeZ) * 1.0;
  if (!/Fretless/.test(item.model)) {
    for (let i = 1; i <= (bass ? 20 : 22); i++) {
      const z = neckEnd - scale * (1 - Math.pow(2, -i / 12));
      if (z < neckStart + 0.005) break;
      const w = neckW1 + (neckW0 - neckW1) * ((neckEnd - z) / neckL);
      k.box(w * 0.98, 0.0016, 0.0015, chrome, [0, fretTop, z], 0.0005, [0, 0, 0], G);
      const zm = neckEnd - scale * (1 - Math.pow(2, -(i - 0.5) / 12));
      if ([3, 5, 7, 9, 15, 17].includes(i)) k.cyl(0.0028, 0.0028, 0.0006, k.plastic('#f2efe6', 0.3), [0, fretTop - 0.0004, zm], [0, 0, 0], 14, G);
      if (i === 12) for (const s of [-1, 1]) k.cyl(0.0026, 0.0026, 0.0006, k.plastic('#f2efe6', 0.3), [s * w * 0.22, fretTop - 0.0004, zm], [0, 0, 0], 14, G);
    }
  }
  k.box(neckW1, 0.004, 0.005, k.plastic('#f2ecdc', 0.3), [0, fretTop + 0.0005, neckEnd - 0.002], 0.001, [0, 0, 0], G);

  // headstock: inline (Strat-ish) or 3+3 / 2+2 paddle with an open-book top
  const inline = shape === 'electric' || shape === 'offset' || (bass && /Groove|Smooth/.test(item.model));
  const hs: [number, number][] = inline
    ? k.smooth(
        [
          [-0.022, 0],
          [0.022, 0],
          [0.026, headL * 0.25],
          [0.05, headL * 0.55],
          [0.045, headL * 0.95],
          [0.02, headL],
          [-0.012, headL * 0.88],
          [-0.03, headL * 0.5],
          [-0.024, headL * 0.2],
        ],
        60,
      )
    : k.smooth(
        [
          [-0.022, 0],
          [0.022, 0],
          [0.04, headL * 0.35],
          [0.042, headL * 0.9],
          [0.022, headL],
          [0, headL * 0.94],
          [-0.022, headL],
          [-0.042, headL * 0.9],
          [-0.04, headL * 0.35],
        ],
        60,
      );
  const headMat =
    acoustic || finishName === 'Natural'
      ? nMat
      : shape === 'singlecut' || hollow
        ? k.plastic('#141416', 0.3, { clearcoat: 1 })
        : new THREE.MeshPhysicalMaterial({ map: finishTex, roughness: 0.35, clearcoat: 0.6, envMapIntensity: 0.6 });
  k.extrude(hs, 0.014, headMat, [0, top + 0.009, neckEnd], [Math.PI / 2, 0, 0], 0.002, G);
  const strings = bass ? 4 : 6;
  const posts: Vec3[] = [];
  for (let i = 0; i < strings; i++) {
    let px: number;
    let pz: number;
    if (inline) {
      pz = neckEnd + headL * (0.2 + (i / (strings - 1)) * 0.68);
      px = 0.028 - (i / (strings - 1)) * 0.02;
      k.part(k.box(0.014, 0.008, 0.009, chrome, [px + 0.03, top + 0.012, pz], 0.003, [0, 0, 0], G));
    } else {
      const half = strings / 2;
      const sgn = i < half ? -1 : 1;
      const j = i < half ? i : strings - 1 - i;
      px = sgn * 0.026;
      pz = neckEnd + headL * (0.3 + (j / Math.max(1, half - 1)) * 0.52);
      k.part(k.box(0.016, 0.008, 0.01, acoustic ? k.metal('#c9a14a', 0.3) : chrome, [sgn * 0.058, top + 0.012, pz], 0.003, [0, 0, 0], G));
      k.cyl(0.002, 0.002, 0.03, chrome, [sgn * 0.043, top + 0.012, pz], [0, 0, Math.PI / 2], 8, G);
    }
    k.cyl(0.0035, 0.0035, 0.012, chrome, [px, top + 0.021, pz], [0, 0, 0], 12, G);
    posts.push([px, top + 0.025, pz]);
  }
  k.plane(
    0.05,
    0.014,
    k.decal(rc.label, { fg: acoustic || finishName === 'Natural' ? '#1a1108' : '#f2f2f2', italic: true }),
    [inline ? 0.0 : 0, top + 0.0172, neckEnd + headL * (inline ? 0.12 : 0.18)],
    [-Math.PI / 2, 0, Math.PI],
    G,
  );

  // strings: bridge → nut → posts
  const strMat = k.metal(acoustic ? '#d8c29a' : '#e0e2e6', 0.15);
  for (let i = 0; i < strings; i++) {
    const sp = bass ? 0.011 : 0.0072;
    const x0 = (-(strings - 1) / 2 + i) * sp;
    const xn = x0 * (neckW1 / (neckW0 * 1.2));
    const yb = acoustic ? top + 0.009 : top + 0.0105;
    const pts: Vec3[] = [[x0, yb, bridgeZ], [xn, fretTop + 0.0028, neckEnd - 0.002], posts[inline ? i : i]];
    for (let s2 = 0; s2 < pts.length - 1; s2++) {
      const a = new THREE.Vector3(...pts[s2]);
      const b = new THREE.Vector3(...pts[s2 + 1]);
      const len = a.distanceTo(b);
      const m = k.cyl(0.00035 + (bass ? 0.0004 : 0) + i * 0.00004, 0.00035 + i * 0.00004, len, strMat, [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], [0, 0, 0], 6, G);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
  }
}

export function synth(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const caseMat = k.plastic(rc.primary, 0.4);
  k.box(W, H, D, caseMat, [0, H / 2, 0], 0.008);
  const white = k.plastic('#f6f4ef', 0.35, { wear: 1.3 });
  const black = k.plastic('#111111', 0.3);
  const keysW = W * 0.92;
  const nWhite = shape === 'piano' ? 52 : shape === 'controller' ? 25 : shape === 'groovebox' ? 0 : 37;
  if (nWhite) {
    const kw = keysW / nWhite;
    const kz = D * 0.2;
    for (let i = 0; i < nWhite; i++) {
      const key = k.box(kw * 0.94, H * 0.18, D * 0.42, white, [-keysW / 2 + kw * (i + 0.5), H * 0.82, kz], 0.0008);
      if (k.r.chance(0.04)) k.part(key);
      const n = i % 7;
      if (n !== 2 && n !== 6 && i < nWhite - 1) k.box(kw * 0.55, H * 0.2, D * 0.26, black, [-keysW / 2 + kw * (i + 1), H * 0.92, kz - D * 0.08], 0.0008);
    }
  } else {
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 4; i++) k.box(W * 0.1, H * 0.12, W * 0.1, k.rubber(r === 0 && i === 0 ? rc.accent : '#3a3b40', 0.7), [-W * 0.3 + i * W * 0.12, H + 0.003, -D * 0.2 + r * W * 0.12], 0.003);
  }
  // control panel: knobs + sliders + screen
  const nKnobs = shape === 'piano' ? 6 : 12;
  for (let i = 0; i < nKnobs; i++) k.part(k.cyl(0.008, 0.009, 0.012, k.plastic('#1d1e22', 0.35), [-W * 0.4 + (i % 6) * W * 0.05, H + 0.006, -D * 0.32 + Math.floor(i / 6) * 0.03], [0, 0, 0], 20));
  for (let i = 0; i < 4; i++) k.box(0.006, 0.006, 0.03, k.plastic(rc.accent, 0.4), [W * 0.05 + i * 0.02, H + 0.003, -D * 0.32], 0.002);
  k.plane(W * 0.14, D * 0.12, k.screen(c.screenOn ? 'scope' : 'off', rc.accent, 2, c.cracked), [W * 0.3, H + 0.0006, -D * 0.3], [-Math.PI / 2, 0, 0]);
  k.plane(W * 0.12, W * 0.03, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#222' : '#eee' }), [-W * 0.38, H + 0.0006, -D * 0.43], [-Math.PI / 2, 0, 0]);
  // wood end cheeks for synths
  if (shape === 'synth') for (const s of [-1, 1]) k.box(0.014, H * 1.1, D, k.wood('#6b4423', 0.45), [s * (W / 2 + 0.007), H * 0.55, 0], 0.003);
}

export function pedal(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const body = k.metal(rc.primary, 0.35);
  k.box(W, H * 0.8, D, body, [0, H * 0.4, 0], 0.006);
  k.box(W * 0.9, H * 0.15, D * 0.35, k.metal('#d9dbe0', 0.25), [0, H * 0.85, D * 0.28], 0.004, [-0.1, 0, 0]);
  k.cyl(0.006, 0.007, H * 0.25, k.metal('#d9dbe0', 0.2), [0, H * 0.95, D * 0.3]);
  for (let i = 0; i < 3; i++) k.part(k.cyl(0.0075, 0.008, 0.012, k.plastic('#141414', 0.35), [(-1 + i) * W * 0.3, H * 0.86, -D * 0.28], [0, 0, 0], 20));
  k.sphere(0.003, new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff2a2a', emissiveIntensity: 1 }), [0, H * 0.81, -D * 0.05]);
  k.plane(W * 0.8, W * 0.2, k.decal(rc.label.toUpperCase(), { fg: luminance(rc.primary) > 0.5 ? '#141414' : '#ffffff' }), [0, H * 0.801, D * 0.02], [-Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) k.cyl(0.005, 0.005, 0.008, k.metal('#c9ccd1', 0.3), [s * (W / 2 + 0.003), H * 0.5, -D * 0.2], [0, 0, Math.PI / 2], 16);
}

export function drill(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const shape = rc.shape;
  const body = k.plastic(rc.primary, 0.45);
  const black = k.rubber('#1d1e22', 0.75);
  const battery = k.plastic('#2a2b2f', 0.5);
  if (shape === 'grinder') {
    k.capsule(H * 0.14, W * 0.55, body, [0, H * 0.25, 0], [0, 0, Math.PI / 2]);
    k.capsule(H * 0.12, W * 0.2, black, [-W * 0.35, H * 0.25, 0], [0, 0, Math.PI / 2]);
    k.cyl(W * 0.25, W * 0.25, 0.003, k.metal('#9a9da3', 0.5), [W * 0.32, H * 0.08, 0], [0, 0, 0], 48);
    k.cyl(W * 0.27, W * 0.27, H * 0.08, k.metal('#c9ccd1', 0.3), [W * 0.32, H * 0.14, -W * 0.04], [0, 0, 0], 48, undefined, true);
    k.plane(W * 0.25, W * 0.06, k.decal(rc.label, { fg: '#111' }), [0, H * 0.25, H * 0.142]);
    return;
  }
  if (shape === 'saw') {
    k.box(W * 0.7, H * 0.5, D * 0.5, body, [0, H * 0.4, 0], 0.02);
    k.cyl(W * 0.35, W * 0.35, 0.002, k.metal('#c9ccd1', 0.35), [W * 0.05, H * 0.3, D * 0.3], [Math.PI / 2, 0, 0], 48);
    k.cyl(W * 0.38, W * 0.38, D * 0.15, k.metal('#8a8d93', 0.4), [W * 0.05, H * 0.36, D * 0.36], [Math.PI / 2, 0, 0], 48, undefined, true);
    k.box(W * 0.9, 0.006, D * 0.9, k.metal('#9a9da3', 0.4), [0, 0.003, 0], 0.002);
    k.box(W * 0.2, H * 0.35, D * 0.18, black, [-W * 0.25, H * 0.7, 0], 0.02, [0, 0, 0.5]);
    k.plane(W * 0.3, W * 0.08, k.decal(rc.label, { fg: '#111' }), [0, H * 0.45, D * 0.251]);
    return;
  }
  // drill: pistol shape
  const g = k.group([0, 0, 0]);
  k.box(W * 0.45, H * 0.14, D * 0.7, battery, [0, H * 0.07, 0], 0.01, [0, 0, 0], g);
  k.box(W * 0.2, H * 0.48, D * 0.6, black, [-W * 0.05, H * 0.38, 0], 0.02, [0, 0, -0.12], g);
  k.capsule(H * 0.13, W * 0.42, body, [W * 0.06, H * 0.72, 0], [0, 0, Math.PI / 2], g);
  k.box(W * 0.16, H * 0.2, D * 0.68, body, [-W * 0.02, H * 0.6, 0], 0.03, [0, 0, -0.1], g);
  k.cyl(H * 0.1, H * 0.12, W * 0.12, black, [W * 0.4, H * 0.72, 0], [0, 0, Math.PI / 2], 24, g);
  k.cyl(H * 0.06, H * 0.08, W * 0.1, k.metal('#2a2b2f', 0.35), [W * 0.5, H * 0.72, 0], [0, 0, Math.PI / 2], 24, g);
  k.part(k.cyl(0.003, 0.003, W * 0.12, k.metal('#c9ccd1', 0.2), [W * 0.6, H * 0.72, 0], [0, 0, Math.PI / 2], 12, g));
  k.part(k.box(0.012, 0.025, 0.014, k.plastic(rc.secondary === '#111111' ? '#c62d2d' : rc.secondary, 0.4), [W * 0.08, H * 0.52, 0], 0.003, [0, 0, 0], g));
  k.plane(W * 0.25, W * 0.06, k.decal(rc.label, { fg: luminance(rc.primary) > 0.5 ? '#111' : '#fff' }), [W * 0.05, H * 0.72, H * 0.131], [0, 0, 0], g);
}

export function wheel(c: BuildCtx) {
  const { k, rc, W, D } = c;
  const R = W / 2;
  const width = D;
  const g = k.group([0, R, 0], [0, 0, 0]);
  const rim = k.metal(rc.primary, rc.primary === '#111111' ? 0.5 : 0.25);
  k.cyl(R, R, width, rim, [0, 0, 0], [Math.PI / 2, 0, 0], 64, g, true);
  k.torus(R * 0.98, width * 0.06, rim, [0, 0, width / 2], [0, 0, 0], Math.PI * 2, g);
  k.torus(R * 0.98, width * 0.06, rim, [0, 0, -width / 2], [0, 0, 0], Math.PI * 2, g);
  k.cyl(R * 0.93, R * 0.93, width * 0.9, k.metal(mixHex(rc.primary, '#000000', 0.4), 0.5), [0, 0, 0], [Math.PI / 2, 0, 0], 64, g, true);
  const face = k.group([0, 0, width * 0.2], [0, 0, 0], g);
  k.cyl(R * 0.18, R * 0.2, width * 0.18, rim, [0, 0, 0], [Math.PI / 2, 0, 0], 32, face);
  k.plane(R * 0.22, R * 0.08, k.decal(rc.label.toUpperCase(), { fg: '#e9e9e9' }), [0, 0, width * 0.092], [0, 0, 0], face);
  const spokes = rc.seed % 2 ? 5 : 10;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const sp = k.box(R * 0.78, R * 0.1, width * 0.12, rim, [Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52, 0], 0.006, [0, 0, a], face);
    sp.scale.set(1, spokes === 5 ? 1.6 : 1, 1);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    k.cyl(R * 0.025, R * 0.025, width * 0.2, k.metal('#d9dbe0', 0.2), [Math.cos(a) * R * 0.1, Math.sin(a) * R * 0.1, width * 0.05], [Math.PI / 2, 0, 0], 6, face);
  }
}

export function autopart(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  switch (rc.shape) {
    case 'rotor': {
      const R = W / 2;
      const iron = k.metal('#8f9298', 0.45);
      k.cyl(R, R, D * 0.6, iron, [0, D * 0.3, 0], [0, 0, 0], 64);
      k.cyl(R * 0.45, R * 0.45, D * 1.2, k.metal('#5c5f65', 0.5), [0, D * 0.6, 0], [0, 0, 0], 48);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        k.cyl(R * 0.04, R * 0.04, D * 1.25, k.plastic('#111', 0.5), [Math.cos(a) * R * 0.28, D * 0.6, Math.sin(a) * R * 0.28], [0, 0, 0], 12);
      }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        k.cyl(R * 0.02, R * 0.02, D * 0.62, k.plastic('#2b2c30', 0.6), [Math.cos(a) * R * 0.72, D * 0.3, Math.sin(a) * R * 0.72], [0, 0, 0], 8);
      }
      return;
    }
    case 'pads': {
      for (let i = 0; i < 2; i++) {
        const out = k.smooth(
          [
            [-W * 0.45, -H * 0.1],
            [W * 0.45, -H * 0.1],
            [W * 0.4, H * 0.35],
            [-W * 0.4, H * 0.35],
          ],
          30,
        );
        k.extrude(out, D * 0.25, k.metal('#2b2c30', 0.5), [0, D * 0.13 + i * D * 0.55, 0], [Math.PI / 2, 0, 0], 0.001);
        k.extrude(
          out.map(([x, y]) => [x * 0.94, y * 0.85] as [number, number]),
          D * 0.2,
          k.rubber('#5a4a3a', 0.95),
          [0, D * 0.32 + i * D * 0.55, 0],
          [Math.PI / 2, 0, 0],
          0.001,
        );
      }
      return;
    }
    case 'caliper': {
      k.box(W * 0.6, H * 0.5, D * 0.8, k.metal(rc.primary === '#111111' ? '#c62d2d' : rc.primary, 0.35), [0, H * 0.25, 0], 0.02);
      k.plane(W * 0.35, W * 0.1, k.decal(rc.label.toUpperCase(), { fg: '#ffffff' }), [0, H * 0.25, D * 0.401]);
      k.cyl(W * 0.42, W * 0.42, 0.012, k.metal('#8f9298', 0.45), [0, H * 0.5, -D * 0.2], [Math.PI / 2, 0, 0], 48);
      return;
    }
    case 'coilover': {
      k.cyl(W * 0.12, W * 0.12, H * 0.9, k.metal('#c9ccd1', 0.2), [0, H * 0.45, 0], [0, 0, 0], 24);
      const pts: Vec3[] = [];
      for (let i = 0; i <= 80; i++) {
        const a = (i / 80) * Math.PI * 14;
        pts.push([Math.cos(a) * W * 0.3, H * 0.15 + (i / 80) * H * 0.6, Math.sin(a) * W * 0.3]);
      }
      k.tube(pts, W * 0.05, k.metal(rc.primary === '#111111' ? '#e64a19' : rc.primary, 0.3));
      k.cyl(W * 0.4, W * 0.4, 0.01, k.metal('#2b2c30', 0.4), [0, H * 0.13, 0]);
      k.cyl(W * 0.4, W * 0.4, 0.01, k.metal('#2b2c30', 0.4), [0, H * 0.78, 0]);
      return;
    }
    default: {
      // headlight / taillight / foglight
      const housing = k.plastic('#16171a', 0.5);
      const lensMat = new THREE.MeshPhysicalMaterial({ color: rc.shape === 'taillight' ? '#b3111c' : '#f4f8ff', roughness: 0.03, transmission: 0.75, thickness: 0.01, clearcoat: 1 });
      if (rc.shape === 'foglight') {
        k.cyl(H * 0.45, H * 0.4, D * 0.6, housing, [0, H * 0.5, 0], [Math.PI / 2, 0, 0], 40);
        k.cyl(H * 0.4, H * 0.4, 0.004, lensMat, [0, H * 0.5, D * 0.3], [Math.PI / 2, 0, 0], 40);
        return;
      }
      const out = k.smooth(
        [
          [-W * 0.5, -H * 0.3],
          [W * 0.5, -H * 0.45],
          [W * 0.45, H * 0.4],
          [-W * 0.45, H * 0.3],
        ],
        40,
      );
      k.extrude(out, D * 0.6, housing, [0, H * 0.5, -D * 0.1], [0, 0, 0], 0.004);
      k.extrude(
        out.map(([x, y]) => [x * 0.98, y * 0.95] as [number, number]),
        0.01,
        lensMat,
        [0, H * 0.5, D * 0.22],
        [0, 0, 0],
        0.003,
      );
      for (const x of [-0.22, 0.18]) {
        k.cyl(H * 0.18, H * 0.18, 0.02, k.metal('#d9dbe0', 0.1), [W * x, H * 0.5, D * 0.12], [Math.PI / 2, 0, 0], 32);
        k.sphere(H * 0.07, new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: rc.shape === 'taillight' ? '#ff2a2a' : '#eaf2ff', emissiveIntensity: 0.6 }), [W * x, H * 0.5, D * 0.14]);
      }
      if (rc.shape !== 'taillight')
        k.tube(
          [
            [-W * 0.4, H * 0.18, D * 0.16],
            [0, H * 0.12, D * 0.17],
            [W * 0.38, H * 0.2, D * 0.16],
          ],
          0.004,
          new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#bfe3ff', emissiveIntensity: 1.2 }),
        );
    }
  }
}

export function ball(c: BuildCtx) {
  const { k, rc, W } = c;
  const R = W / 2;
  const tex = ballTexture(rc.shape, rc.primary, rc.secondary, rc.label);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: rc.shape === 'basketball' ? 0.8 : 0.5, bumpMap: tex, bumpScale: 0.5 });
  if (rc.shape === 'football') {
    k.sphere(R, mat, [0, R * 0.62, 0], [0.62, 0.62, 1.1]);
    for (let i = 0; i < 8; i++) k.box(R * 0.08, 0.004, R * 0.04, k.plastic('#f4f1ea', 0.6), [0, R * 1.23, -R * 0.2 + i * R * 0.06], 0.001);
    return;
  }
  k.sphere(R, mat, [0, R, 0]);
}

function ballTexture(kind: string, hex: string, sec: string, brand: string): THREE.Texture {
  const [cv, g] = makeCanvas(512, 256);
  const base = kind === 'basketball' ? '#d9622b' : kind === 'football' ? '#7a3f1d' : kind === 'volleyball' ? '#f6f2e6' : '#f6f6f4';
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 256);
  if (kind === 'basketball') {
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 512, Math.random() * 256, 1.5, 1.5);
    }
    g.strokeStyle = '#1b1b1b';
    g.lineWidth = 5;
    for (const x of [0, 128, 256, 384]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 256);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, 128);
    g.lineTo(512, 128);
    g.stroke();
  } else if (kind === 'soccer') {
    g.fillStyle = hex === '#ffffff' ? '#111' : hex;
    for (let i = 0; i < 12; i++) {
      const x = (i % 6) * 90 + (Math.floor(i / 6) % 2) * 45 + 20;
      const y = Math.floor(i / 6) * 128 + 40;
      g.beginPath();
      for (let p = 0; p < 5; p++) g.lineTo(x + Math.cos((p / 5) * Math.PI * 2) * 24, y + Math.sin((p / 5) * Math.PI * 2) * 24);
      g.fill();
    }
  } else if (kind === 'volleyball') {
    g.fillStyle = hex;
    g.fillRect(0, 70, 512, 40);
    g.fillStyle = sec;
    g.fillRect(0, 160, 512, 40);
  }
  g.fillStyle = kind === 'volleyball' || kind === 'soccer' ? '#222' : '#111';
  g.font = '900 26px Inter, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText(brand.toUpperCase(), 190, 140);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function dumbbell(c: BuildCtx) {
  const { k, rc, W, H, D } = c;
  const iron = k.metal('#2b2c30', 0.55);
  const rubber = k.rubber(rc.primary === '#111111' ? '#1d1d1f' : rc.primary, 0.75);
  if (rc.shape === 'kettlebell') {
    k.sphere(H * 0.36, iron, [0, H * 0.36, 0], [1, 0.95, 1]);
    k.torus(H * 0.22, H * 0.06, iron, [0, H * 0.78, 0], [0, 0, 0], Math.PI);
    k.plane(H * 0.24, H * 0.1, k.decal(`${rc.label}`, { fg: '#e8e8e8' }), [0, H * 0.4, H * 0.355]);
    return;
  }
  const g = k.group([0, H / 2, 0], [0, 0, Math.PI / 2]);
  k.cyl(H * 0.12, H * 0.12, W * 0.42, k.metal('#c9ccd1', 0.25), [0, 0, 0], [0, 0, 0], 24, g);
  for (const s of [-1, 1]) {
    if (rc.shape === 'adjustable') {
      for (let i = 0; i < 5; i++) k.cyl(H * (0.5 - i * 0.03), H * (0.5 - i * 0.03), W * 0.05, i % 2 ? iron : rubber, [0, s * (W * 0.24 + i * W * 0.055), 0], [0, 0, 0], 32, g);
    } else {
      k.cyl(H * 0.5, H * 0.5, W * 0.28, rubber, [0, s * W * 0.36, 0], [0, 0, 0], 6, g);
    }
  }
  k.plane(H * 0.6, H * 0.2, k.decal(rc.label, { fg: '#e8e8e8' }), [W * 0.36, H * 0.5, H * 0.435], [0, 0, 0]);
  void D;
}
