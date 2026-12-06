import * as THREE from 'three';
import type { Vec3 } from '../kit';
import { cached, makeCanvas, woodTexture } from '../kit';
import { luminance, mixHex } from '../../catalog/colors';
import type { BuildCtx } from '../types';

/* Rackets, paddles and skateboards. Both lie flat with their length along z. */

const contrast = (hex: string, against: string) => (Math.abs(luminance(hex) - luminance(against)) > 0.22 ? hex : luminance(against) > 0.5 ? '#1b1b1d' : '#f2f2f2');

/** Overlapping grip wrap: diagonal bands with a shadowed edge and perforations. */
function gripTexture(hex: string): THREE.Texture {
  return cached(`gripwrap:${hex}`, () => {
    const [cv, g] = makeCanvas(64, 256);
    g.fillStyle = hex;
    g.fillRect(0, 0, 64, 256);
    const dark = luminance(hex) > 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.55)';
    const light = 'rgba(255,255,255,0.12)';
    for (let y = -64; y < 320; y += 32) {
      g.strokeStyle = dark;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(64, y + 22);
      g.stroke();
      g.strokeStyle = light;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, y + 4);
      g.lineTo(64, y + 26);
      g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let x = 6; x < 64; x += 12) {
        g.beginPath();
        g.arc(x, y + 14 + x * 0.34, 1.4, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 3);
    return t;
  });
}

/** String bed inside an ellipse: mains and crosses, a stencilled brand initial, broken strings when worn out. */
function stringTexture(hex: string, mains: number, crosses: number, letter: string, stencil: string, broken: boolean): THREE.Texture {
  return cached(`strings:${hex}:${mains}:${crosses}:${letter}:${stencil}:${broken}`, () => {
    const w = 256;
    const h = 320;
    const [cv, g] = makeCanvas(w, h);
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.ellipse(w / 2, h / 2, w / 2 - 1, h / 2 - 1, 0, 0, Math.PI * 2);
    g.clip();
    g.strokeStyle = hex;
    g.lineWidth = 2.2;
    for (let i = 1; i <= mains; i++) {
      const x = (i / (mains + 1)) * w;
      if (broken && (i === Math.round(mains / 2) || i === Math.round(mains / 2) + 1)) {
        // snapped: two curled stubs
        g.beginPath();
        g.moveTo(x, 0);
        g.quadraticCurveTo(x + 6, h * 0.36, x + 14, h * 0.42);
        g.moveTo(x, h);
        g.quadraticCurveTo(x - 6, h * 0.62, x - 12, h * 0.55);
        g.stroke();
        continue;
      }
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let j = 1; j <= crosses; j++) {
      const y = (j / (crosses + 1)) * h;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    // stencil: only where there is string
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = stencil;
    g.font = `900 ${Math.round(h * 0.42)}px Inter, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(letter, w / 2, h / 2);
    g.restore();
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

function ellipsePts(a: number, b: number, zc: number, y: number, n = 72, from = 0, to = Math.PI * 2): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const f = from + ((to - from) * i) / (to - from >= Math.PI * 2 - 1e-6 ? n : n - 1);
    out.push([Math.sin(f) * a, y, zc - Math.cos(f) * b]);
  }
  return out;
}

export function racket(c: BuildCtx) {
  const { k, rc, W, H } = c;
  const L = H;
  const frameHex = rc.primary;
  const frame = k.plastic(frameHex, 0.26, { clearcoat: 0.9 });
  const accent = contrast(rc.accent, frameHex);
  const accentMat = k.plastic(accent, 0.3, { clearcoat: 0.8 });
  const gripHex = luminance(frameHex) > 0.75 ? '#1d1d1f' : /Junior/.test(c.item.model) ? accent : '#f1efe8';
  const grip = new THREE.MeshStandardMaterial({ map: gripTexture(gripHex), roughness: 0.85, metalness: 0 });
  const dark = k.plastic('#1b1c1f', 0.45);
  if (rc.shape === 'paddle') return paddle(c, frame, accent, new THREE.MeshStandardMaterial({ map: gripTexture('#1d1d1f'), roughness: 0.85, metalness: 0 }));

  const badminton = rc.shape === 'badminton';
  const a = badminton ? W * 0.36 : W * 0.47;
  const b = badminton ? a * 1.2 : L * 0.25;
  const r = badminton ? 0.0034 : 0.0075;
  const yc = badminton ? 0.0045 : 0.0105;
  const zc = -L / 2 + b + r;
  const g = k.group([0, yc, 0]);

  // frame hoop (slightly flattened beam), bumper guard over the top
  const hoop = k.tube(ellipsePts(a, b, zc, 0), r, frame, true, g);
  hoop.scale.y = badminton ? 1.25 : 1.45;
  if (!badminton) {
    const bumper = k.tube(ellipsePts(a, b, zc, 0, 24, -0.75, 0.75), r * 1.12, dark, false, g);
    bumper.scale.y = 1.5;
    // grommet strip hint along the sides
    const gs = k.tube(ellipsePts(a * 1.004, b * 1.003, zc, 0, 20, 1.2, 2.0), r * 0.5, dark, false, g);
    gs.scale.y = 1.2;
    const gs2 = k.tube(ellipsePts(a * 1.004, b * 1.003, zc, 0, 20, -2.0, -1.2), r * 0.5, dark, false, g);
    gs2.scale.y = 1.2;
  }

  // strings
  const broken = k.wear > 0.8;
  const strMat = new THREE.MeshStandardMaterial({
    map: stringTexture(badminton ? '#f4f4f0' : mixHex(accent, '#ffffff', 0.35), badminton ? 22 : 16, badminton ? 24 : 19, c.rc.label[0] ?? 'A', mixHex(accent, '#000000', 0.25), broken),
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.6,
  });
  const strings = k.plane((a - r * 0.8) * 2, (b - r * 0.8) * 2, strMat, [0, 0, zc], [-Math.PI / 2, 0, 0], g);
  strings.renderOrder = 1;

  let zShaft: number;
  if (badminton) {
    // T-joint, long steel shaft
    k.cyl(0.0042, 0.0042, 0.03, frame, [0, 0, zc + b + 0.012], [Math.PI / 2, 0, 0], 12, g);
    zShaft = zc + b + 0.025;
    const zh = L / 2 - L * 0.3;
    k.cyl(0.0034, 0.0042, zh - zShaft, k.metal('#c9ccd1', 0.22), [0, 0, (zShaft + zh) / 2], [Math.PI / 2, 0, 0], 12, g);
    k.cyl(0.0105, 0.0085, 0.02, frame, [0, 0, zh + 0.006], [Math.PI / 2, 0, 0], 16, g);
    zShaft = zh + 0.012;
  } else {
    // open throat: two arms from the hoop into the shaft
    const fa = Math.PI - 0.62;
    const z0 = zc + b + L * 0.09;
    for (const s of [1, -1]) {
      const arm = k.tube(
        [
          [s * Math.sin(fa) * a, 0, zc - Math.cos(fa) * b],
          [s * a * 0.32, 0, zc + b + L * 0.035],
          [s * 0.009, 0, z0],
          [s * 0.006, 0, z0 + 0.02],
        ],
        r * 0.95,
        frame,
        false,
        g,
      );
      arm.scale.y = 1.4;
    }
    // throat bridge decal + accent paint on the shaft
    zShaft = z0 + 0.012;
    const zh = L / 2 - L * 0.3;
    k.cyl(0.0105, 0.0125, zh - zShaft, frame, [0, 0, (zShaft + zh) / 2], [Math.PI / 2, 0, 0], 8, g);
    k.cyl(0.0112, 0.0112, (zh - zShaft) * 0.35, accentMat, [0, 0, zShaft + (zh - zShaft) * 0.55], [Math.PI / 2, 0, 0], 8, g);
    k.plane(0.05, 0.012, k.decal(rc.label.toUpperCase(), { fg: luminance(frameHex) > 0.5 ? '#151515' : '#ffffff' }), [0, 0.0122, zShaft + (zh - zShaft) * 0.2], [-Math.PI / 2, 0, Math.PI / 2], g);
    zShaft = zh;
  }

  // handle: octagonal grip, butt cap
  const hr = badminton ? 0.0118 : 0.0148;
  const hEnd = L / 2 - 0.012;
  const handle = k.cyl(hr, hr * 0.96, hEnd - zShaft, grip, [0, 0, (zShaft + hEnd) / 2], [Math.PI / 2, 0, 0], 8, g);
  handle.rotation.y = Math.PI / 8;
  k.cyl(hr * 1.07, hr * 1.07, 0.012, dark, [0, 0, hEnd + 0.006], [Math.PI / 2, 0, 0], 8, g);
  k.plane(hr * 1.2, hr * 1.2, k.decal((rc.label[0] ?? 'A').toUpperCase(), { fg: '#ffffff', w: 128, h: 128 }), [0, 0, hEnd + 0.0122], [0, 0, 0], g);
  // the grip's finishing tape
  k.cyl(hr * 1.02, hr * 1.02, 0.01, dark, [0, 0, zShaft + 0.006], [Math.PI / 2, 0, 0], 8, g);
}

function paddle(c: BuildCtx, frame: THREE.Material, accent: string, grip: THREE.Material) {
  const { k, rc, W, H } = c;
  // a paddle is much shorter than the racket box it shares dimensions with
  const L = Math.min(H, 0.43);
  const fw = Math.min(W * 0.72, 0.2);
  const fl = L * 0.66;
  const t = 0.014;
  const z1 = -L / 2;
  const z2 = z1 + fl;
  const rr = fw * 0.32;
  // rounded rectangle face in (x, z): big radius at the tip, small at the handle
  const r2 = rr * 0.4;
  const pts: [number, number][] = [];
  const arc = (cx: number, cz: number, r: number, a0: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  };
  arc(fw / 2 - rr, z1 + rr, rr, -Math.PI / 2);
  arc(fw / 2 - r2, z2 - r2, r2, 0);
  arc(-fw / 2 + r2, z2 - r2, r2, Math.PI / 2);
  arc(-fw / 2 + rr, z1 + rr, rr, Math.PI);
  // extrude lies in XY; rotate so shape y → world +z
  const face = k.plastic(rc.primary, 0.5);
  k.extrude(
    pts.map(([x, z]) => [x, z] as [number, number]),
    t,
    face,
    [0, t / 2 + 0.002, 0],
    [Math.PI / 2, 0, 0],
    0.0015,
  );
  // edge guard
  const guard = k.tube(
    pts.map(([x, z]) => [x * 1.005, t / 2 + 0.002, z] as Vec3),
    0.0045,
    k.plastic('#16171a', 0.5),
    true,
  );
  guard.scale.y = 1.5;
  guard.position.y = -(t / 2 + 0.002) * 0.5;
  // face graphic: brand panel with a sweep of the accent colour
  const tex = cached(`paddleface:${rc.primary}:${accent}:${rc.label}:${k.knockoff}`, () => {
    const [cv, g] = makeCanvas(256, 384);
    g.fillStyle = rc.primary;
    g.fillRect(0, 0, 256, 384);
    const grd = g.createLinearGradient(0, 0, 256, 384);
    grd.addColorStop(0, mixHex(rc.primary, '#ffffff', 0.12));
    grd.addColorStop(1, mixHex(rc.primary, '#000000', 0.18));
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 384);
    g.fillStyle = accent;
    g.beginPath();
    g.moveTo(0, 250);
    g.bezierCurveTo(80, 200, 170, 300, 256, 220);
    g.lineTo(256, 270);
    g.bezierCurveTo(170, 350, 80, 250, 0, 300);
    g.closePath();
    g.fill();
    // carbon-fibre-ish texture lines
    g.strokeStyle = 'rgba(255,255,255,0.05)';
    for (let i = -384; i < 384; i += 6) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 384, 384);
      g.stroke();
    }
    g.save();
    g.translate(128, 130);
    g.rotate(-Math.PI / 2);
    g.fillStyle = luminance(rc.primary) > 0.5 ? '#141414' : '#ffffff';
    g.font = '900 54px Inter, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText((k.knockoff ? rc.label.replace(/o/i, '0') : rc.label).toUpperCase(), 0, 0, 230);
    g.restore();
    const t2 = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t2.colorSpace = THREE.SRGBColorSpace;
    return t2;
  });
  k.plane(fw * 0.92, fl * 0.92, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }), [0, t + 0.0036, (z1 + z2) / 2], [-Math.PI / 2, 0, 0]);
  // throat + handle
  const hz0 = z2 - 0.005;
  const hz1 = L / 2 - 0.012;
  k.box(fw * 0.16, t * 1.6, hz1 - hz0, grip, [0, t * 0.8 + 0.002, (hz0 + hz1) / 2], 0.006);
  k.box(fw * 0.18, t * 1.75, 0.014, k.plastic('#16171a', 0.5), [0, t * 0.875 + 0.002, hz1 + 0.006], 0.005);
  k.box(fw * 0.3, t * 1.1, 0.03, frame, [0, t * 0.55 + 0.002, hz0 + 0.008], 0.006);
}

/* ───────────────────────── skateboards ───────────────────────── */

/** Bottom graphic for one deck section; uv = shape coordinates mapped into the section. */
function deckArtSection(
  hex: string,
  accent: string,
  brand: string,
  natural: boolean,
  multi: boolean,
  section: 'nose' | 'mid' | 'tail',
  w: number,
  len: number,
  total: number,
  seed: number,
  wear: number,
): THREE.Texture {
  const key = `deckart:${hex}:${accent}:${brand}:${natural}:${multi}:${section}:${Math.round(w * 1000)}:${Math.round(len * 1000)}:${Math.round(total * 1000)}:${seed % 5}:${Math.round(wear * 5)}`;
  return cached(key, () => {
    // paint the whole deck, then crop the section
    const PW = 256;
    const PH = Math.round((PW * total) / w);
    const [full, g] = makeCanvas(PW, PH);
    if (natural) {
      const wood = woodTexture('#caa070', seed, 0).image as CanvasImageSource;
      for (let y = 0; y < PH; y += PW) g.drawImage(wood, 0, y, PW, PW);
    } else if (multi) {
      const cols = ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#457b9d', '#7b2cbf'];
      const band = PH / cols.length;
      cols.forEach((col, i) => {
        g.fillStyle = col;
        g.fillRect(0, i * band, PW, band + 1);
      });
    } else {
      g.fillStyle = hex;
      g.fillRect(0, 0, PW, PH);
      g.strokeStyle = mixHex(hex, '#ffffff', 0.3);
      g.lineWidth = 10;
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        g.arc(PW / 2, PH / 2, PW * 0.2 + i * 26, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // brand down the length
    g.save();
    g.translate(PW / 2, PH / 2);
    g.rotate(-Math.PI / 2);
    g.fillStyle = natural ? 'rgba(40,24,10,0.85)' : luminance(hex) > 0.6 && !multi ? '#141414' : '#ffffff';
    g.font = `900 ${Math.round(PW * 0.34)}px Inter, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(brand.toUpperCase(), 0, 0, PH * 0.6);
    g.fillStyle = accent;
    g.fillRect(-PH * 0.28, PW * 0.2, PH * 0.56, PW * 0.04);
    g.restore();
    // worn: graphic scraped away at the tails (bare wood shows through)
    if (wear > 0.1) {
      const wood = woodTexture('#caa070', seed + 1, 0).image as CanvasImageSource;
      g.save();
      g.beginPath();
      let s = seed;
      const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
      for (let i = 0; i < 40 * wear; i++) {
        const end = rnd() < 0.5 ? rnd() * PH * 0.16 : PH - rnd() * PH * 0.16;
        const x = rnd() * PW;
        g.rect(x, end, 4 + rnd() * 30, 2 + rnd() * 5);
      }
      for (let i = 0; i < 25 * wear; i++) g.rect(rnd() * PW, rnd() * PH, 2 + rnd() * 20, 1 + rnd() * 2);
      g.clip();
      g.drawImage(wood, 0, 0, PW, PH);
      g.restore();
    }
    // crop: shape coordinates run from the section's start along +y
    const startFrac = section === 'nose' ? 0 : section === 'mid' ? (total - len) / 2 / total : 1 - len / total;
    const ch = Math.max(4, Math.round((PH * len) / total));
    const [cv, g2] = makeCanvas(PW, ch);
    // the tail section is built turned 180° about the board's vertical axis
    if (section === 'tail') {
      g2.translate(PW, ch);
      g2.scale(-1, -1);
    }
    g2.drawImage(full as CanvasImageSource, 0, PH * startFrac, PW, ch, 0, 0, PW, ch);
    const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

export function skateboard(c: BuildCtx) {
  const { k, rc, W, H, D, item } = c;
  const shape = rc.shape;
  const long = shape === 'longboard' || shape === 'electric';
  const L = D;
  const Wd = W;
  const t = 0.011;
  const graphic = item.variant.find(([n]) => n === 'Graphic')?.[1] ?? 'Natural';
  const natural = graphic === 'Natural';
  const multi = graphic === 'Multicolor';
  const accent = contrast(rc.accent, rc.primary);
  const wheelR = shape === 'street' ? 0.026 : shape === 'cruiser' ? 0.03 : 0.035;
  const wheelW = shape === 'street' ? 0.032 : shape === 'cruiser' ? 0.042 : 0.048;
  const truckH = H - wheelR * 2 - t > 0.02 ? Math.min(0.05, H - wheelR * 2 - t) : 0.03;
  const deckY = wheelR * 2 + truckH * 0.55;
  // the board is built wheels-down, then turned over for display so the graphic and trucks show
  const flip = c.pose === 'display';
  const root = k.group([0, 0, 0], [0, 0, flip ? Math.PI : 0]);

  // deck: centre section plus kicked nose/tail sections, each an extrude in (x, length)
  const kick = shape === 'street' ? 0.3 : shape === 'cruiser' ? 0.22 : 0.06;
  const kickNose = shape === 'street' ? kick : shape === 'cruiser' ? 0.04 : kick;
  const tipLen = long ? L * 0.14 : L * 0.17;
  const midLen = L - tipLen * 2;
  const roundEnd = (len: number, point = false): [number, number][] => {
    const pts: [number, number][] = [
      [-Wd / 2, 0],
      [Wd / 2, 0],
    ];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      const ex = Math.cos(a) * Wd * 0.5;
      const ey = len - Wd * 0.5 + Math.sin(a) * (point ? Wd * 0.7 : Wd * 0.5);
      pts.push([ex, Math.min(len, ey)]);
    }
    return pts;
  };
  const midOutline: [number, number][] = [
    [-Wd / 2, -midLen / 2],
    [Wd / 2, -midLen / 2],
    [Wd / 2, midLen / 2],
    [-Wd / 2, midLen / 2],
  ];
  const grip = k.fabric('#141414', 'felt');
  const deckMat = (section: 'nose' | 'mid' | 'tail', len: number, ox: number) => {
    const tex = deckArtSection(rc.primary, accent, rc.label, natural, multi, section, Wd, len, L, rc.seed, k.wear);
    // extrude caps carry shape coordinates as uv: map them onto the cropped art
    const tt = tex;
    tt.repeat.set(1 / Wd, 1 / len);
    tt.offset.set(0.5, ox);
    return new THREE.MeshStandardMaterial({ map: tt, roughness: 0.55, metalness: 0 });
  };
  // centre
  const sideWood = k.wood('#caa070', 0.6);
  const mid = k.extrude(midOutline, t, deckMat('mid', midLen, 0.5), [0, deckY, 0], [Math.PI / 2, 0, 0], 0.0018, root);
  mid.material = [mid.material as THREE.Material, sideWood];
  k.extrude(
    midOutline.map(([x, y]) => [x * 0.985, y] as [number, number]),
    0.0008,
    grip,
    [0, deckY + t / 2 + 0.0024, 0],
    [Math.PI / 2, 0, 0],
    0,
    root,
  );
  // nose (+z) and tail (−z)
  for (const [sgn, kk, section] of [
    [1, kickNose, 'nose'],
    [-1, kick, 'tail'],
  ] as const) {
    const pivot = k.group([0, deckY, (sgn * midLen) / 2], [-sgn * kk, sgn > 0 ? 0 : Math.PI, 0], root);
    const out = roundEnd(tipLen, long && shape === 'longboard');
    const m = k.extrude(out, t, deckMat(section, tipLen, 0), [0, 0, 0], [Math.PI / 2, 0, 0], 0.0018, pivot);
    m.material = [m.material as THREE.Material, sideWood];
    k.extrude(
      out.map(([x, y]) => [x * 0.985, y * 0.99] as [number, number]),
      0.0008,
      grip,
      [0, t / 2 + 0.0024, 0],
      [Math.PI / 2, 0, 0],
      0,
      pivot,
    );
  }
  // grip tape logo cut-out near the nose
  k.plane(Wd * 0.5, Wd * 0.14, k.decal(rc.label.toUpperCase(), { fg: '#3a3a3a' }), [0, deckY + t / 2 + 0.0034, midLen * 0.32], [-Math.PI / 2, 0, Math.PI], root);

  // trucks + wheels
  const metal = k.metal('#c9ccd1', 0.28);
  const bush = k.plastic(mixHex(accent, '#ffffff', 0.2), 0.6);
  const urethane = k.plastic(multi || natural ? '#f2ead6' : mixHex(rc.accent, '#ffffff', 0.25), 0.55);
  const tz = midLen / 2 - 0.05;
  for (const s of [1, -1]) {
    const z = s * tz;
    const yb = deckY - t / 2 - 0.004;
    k.box(0.055, 0.007, 0.08, metal, [0, yb - 0.0035, z], 0.002, [0, 0, 0], root);
    for (const bx of [-0.017, 0.017]) for (const bz of [-0.028, 0.028]) k.cyl(0.0035, 0.0035, 0.004, k.metal('#2b2c30', 0.4), [bx, deckY + t / 2 + 0.003, z + bz], [0, 0, 0], 8, root);
    k.cyl(0.012, 0.013, truckH * 0.35, bush, [0, yb - 0.01, z - s * 0.012], [0, 0, 0], 16, root);
    // hanger: tapered bar across, axle through it
    const hy = wheelR + 0.002;
    k.box(Wd * 0.62, 0.016, 0.022, metal, [0, hy + 0.004, z], 0.006, [0, 0, 0], root);
    k.box(0.03, truckH * 0.55, 0.02, metal, [0, (hy + yb) / 2, z - s * 0.006], 0.004, [0.25 * s, 0, 0], root);
    k.cyl(0.0035, 0.0035, Wd + wheelW * 1.6, k.metal('#e0e2e6', 0.2), [0, hy, z], [0, 0, Math.PI / 2], 10, root);
    for (const sx of [-1, 1]) {
      const wx = sx * (Wd * 0.5 + wheelW * 0.3);
      const prof: [number, number][] = [
        [0.006, -wheelW / 2],
        [wheelR * 0.82, -wheelW / 2],
        [wheelR, -wheelW * 0.32],
        [wheelR, wheelW * 0.32],
        [wheelR * 0.82, wheelW / 2],
        [0.006, wheelW / 2],
      ];
      const wheel = k.lathe(prof, urethane, [wx, hy, z], [0, 0, Math.PI / 2], root);
      void wheel;
      k.cyl(wheelR * 0.42, wheelR * 0.42, wheelW * 1.02, k.plastic('#2b2c30', 0.4), [wx, hy, z], [0, 0, Math.PI / 2], 20, root);
      k.cyl(0.005, 0.005, 0.006, k.metal('#e0e2e6', 0.2), [sx * (Wd * 0.5 + wheelW * 0.85), hy, z], [0, 0, Math.PI / 2], 6, root);
    }
  }
  if (shape === 'electric') {
    k.box(Wd * 0.62, 0.028, midLen * 0.5, k.plastic('#16171a', 0.45), [0, deckY - t / 2 - 0.016, 0], 0.008, [0, 0, 0], root);
    k.plane(Wd * 0.3, 0.012, k.decal('POWER', { fg: '#7be0ff' }), [0, deckY - t / 2 - 0.0305, midLen * 0.1], [Math.PI / 2, 0, 0], root);
    for (const sx of [-1, 1]) k.cyl(0.02, 0.02, 0.05, k.metal('#3a3c40', 0.35), [sx * Wd * 0.22, wheelR + 0.024, -tz - 0.03], [0, 0, Math.PI / 2], 24, root);
  }
  void H;
}
