import * as THREE from 'three';
import { Rng } from '../lib/rng';
import type { PackageSpec } from '../shipping/shipping';
import { cardboardTexture, shippingLabelTexture, tapeTexture } from './textures';

/*
 * The shipping package, built to its real outer dimensions (PackageSpec, cm → m):
 * a corrugated box with four hinged top flaps and peelable tape, a bubble/padded mailer
 * with a tear strip, or a mailing tube with an end cap. Base sits on y = 0, centred.
 */

const CM = 0.01;

/* ───────────────────────── peelable tape ───────────────────────── */

export interface TapePathPoint {
  p: THREE.Vector3;
  /** outward surface normal */
  n: THREE.Vector3;
}

/**
 * A strip of tape following a path over the package's surface. `peel(k)` lifts it from
 * the start (k = 0 stuck flat … 1 fully off); the lifted part folds back up in a gentle
 * curl. `fly(k)` then tosses the loose strip away.
 */
export class PeelTape {
  mesh: THREE.Mesh;
  private rest: {
    p: THREE.Vector3;
    n: THREE.Vector3;
    t: THREE.Vector3;
    side: THREE.Vector3;
    s: number;
  }[] = [];
  private len = 0;
  private width: number;
  private geo: THREE.BufferGeometry;

  constructor(path: TapePathPoint[], width: number, mat: THREE.Material, samples = 48) {
    this.width = width;
    // resample the polyline evenly
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + path[i].p.distanceTo(path[i - 1].p));
    this.len = cum[cum.length - 1];
    for (let k = 0; k <= samples; k++) {
      const s = (k / samples) * this.len;
      let i = 1;
      while (i < path.length - 1 && cum[i] < s) i++;
      const seg = Math.max(1e-6, cum[i] - cum[i - 1]);
      const f = Math.min(1, Math.max(0, (s - cum[i - 1]) / seg));
      const p = path[i - 1].p.clone().lerp(path[i].p, f);
      const n = path[i - 1].n.clone().lerp(path[i].n, f).normalize();
      // tangent of the nearest non-degenerate segment (corners repeat a point with a new normal)
      let j = i;
      while (j < path.length - 1 && path[j].p.distanceToSquared(path[j - 1].p) < 1e-12) j++;
      while (j > 1 && path[j].p.distanceToSquared(path[j - 1].p) < 1e-12) j--;
      const t = path[j].p
        .clone()
        .sub(path[j - 1].p)
        .normalize();
      const side = new THREE.Vector3().crossVectors(t, n).normalize();
      this.rest.push({ p, n, t, side, s });
    }
    this.geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.rest.length * 2 * 3);
    const uv = new Float32Array(this.rest.length * 2 * 2);
    const idx: number[] = [];
    this.rest.forEach((r, k) => {
      uv.set([r.s / (width * 4), 0, r.s / (width * 4), 1], k * 4);
      if (k < this.rest.length - 1) {
        const a = k * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.peel(0);
  }

  get length(): number {
    return this.len;
  }

  peel(k: number): void {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const sf = Math.min(1, Math.max(0, k)) * this.len;
    // the peel front
    let fi = this.rest.findIndex((r) => r.s >= sf);
    if (fi < 0) fi = this.rest.length - 1;
    const F = this.rest[fi];
    const lift = F.n.clone().multiplyScalar(0.85).addScaledVector(F.t, -0.5).normalize();
    const eps = 0.0007;
    this.rest.forEach((r, k2) => {
      let c: THREE.Vector3;
      if (r.s >= sf || k <= 0) c = r.p.clone().addScaledVector(r.n, eps);
      else {
        const d = sf - r.s;
        // curl: the further from the front, the more it bends back over itself
        const bend = Math.min(1, d / (this.width * 6));
        const dir = lift
          .clone()
          .lerp(F.n, bend * 0.4)
          .normalize();
        c = F.p
          .clone()
          .addScaledVector(F.n, eps)
          .addScaledVector(dir, d)
          .addScaledVector(F.t, -d * bend * 0.15);
      }
      const side = (r.s >= sf ? r.side : F.side).clone().multiplyScalar(this.width / 2);
      pos.setXYZ(k2 * 2, c.x - side.x, c.y - side.y, c.z - side.z);
      pos.setXYZ(k2 * 2 + 1, c.x + side.x, c.y + side.y, c.z + side.z);
    });
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }

  /** After peeling: fling the loose strip up and away, fading out. */
  fly(k: number, dir: THREE.Vector3): void {
    const e = Math.min(1, k);
    this.mesh.position.copy(dir).multiplyScalar(e * this.len * 1.5);
    this.mesh.position.y += Math.sin(e * Math.PI) * this.len * 0.4;
    this.mesh.rotation.set(e * 0.6, e * 1.4, e * 0.3);
    const m = this.mesh.material as THREE.MeshPhysicalMaterial;
    m.opacity = (m.userData.baseOpacity ?? 0.85) * (1 - e);
    this.mesh.visible = e < 0.999;
  }

  dispose(): void {
    this.geo.dispose();
  }
}

/* ───────────────────────── package model ───────────────────────── */

export interface Flap {
  pivot: THREE.Group;
  axis: 'x' | 'z';
  /** signed open angle (radians) */
  open: number;
  /** the minor (under) flaps open first */
  order: number;
}

export interface Shipper {
  root: THREE.Group;
  spec: PackageSpec;
  /** outer size in m, as it lies on the table */
  outer: THREE.Vector3;
  /** cavity size and the y of its floor */
  inner: THREE.Vector3;
  floorY: number;
  flaps: Flap[];
  tapes: PeelTape[];
  /** how the contents come out */
  opening: 'top' | 'end' | 'cap';
  /** tube end cap (pops off) */
  cap: THREE.Object3D | null;
  /** mailer body (puffs open at the end) */
  body: THREE.Mesh | null;
  /** clickable meshes (for the "open it" interaction) */
  hit: THREE.Object3D[];
  dispose: () => void;
}

export interface ShipperOpts {
  seed: number;
  carrier: string;
  tracking: string;
  from: string;
  to: string;
  toName: string;
  weightKg: number;
  fragile: boolean;
  premium: boolean;
  quality: 'high' | 'balanced';
}

export function buildShipper(spec: PackageSpec, o: ShipperOpts): Shipper {
  if (spec.kind === 'bubble_mailer' || spec.kind === 'padded_mailer') return buildMailer(spec, o);
  if (spec.kind === 'tube') return buildTube(spec, o);
  return buildBox(spec, o);
}

function labelMesh(o: ShipperOpts, w: number, d: number): THREE.Mesh {
  const lw = Math.min(0.15, w * 0.62);
  const lh = Math.min(lw / 1.5, d * 0.62);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(lh * 1.5, lh),
    new THREE.MeshStandardMaterial({
      map: shippingLabelTexture({
        carrier: o.carrier,
        tracking: o.tracking,
        from: o.from,
        to: o.to,
        toName: o.toName,
        weight: `${o.weightKg.toFixed(1)} KG`,
        priority: o.premium,
      }),
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function tapeMaterial(kind: Parameters<typeof tapeTexture>[0]): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    map: tapeTexture(kind),
    transparent: true,
    opacity: kind === 'plain' ? 0.82 : 0.96,
    roughness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  m.userData.baseOpacity = m.opacity;
  return m;
}

/** Dent a geometry inward near a point (crushed corners). */
function dent(geo: THREE.BufferGeometry, at: THREE.Vector3, radius: number, depth: number, dir: THREE.Vector3): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const d = v.distanceTo(at);
    if (d < radius) {
      const f = Math.cos((d / radius) * (Math.PI / 2)) ** 2;
      v.addScaledVector(dir, depth * f);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
}

function buildBox(spec: PackageSpec, o: ShipperOpts): Shipper {
  const r = new Rng(o.seed);
  // flat boxes lie down on the table (thin side up)
  const flat = spec.kind === 'flat_box';
  const [ow, oh, od] = spec.outer;
  const W = ow * CM;
  const H = (flat ? od : oh) * CM;
  const D = (flat ? oh : od) * CM;
  const t = Math.min(0.005, Math.min(W, H, D) * 0.035);
  const root = new THREE.Group();
  const seg = o.quality === 'high' ? 8 : 4;
  const wallMat = new THREE.MeshStandardMaterial({
    map: cardboardTexture(o.seed, {
      reused: spec.reused,
      print: spec.reused ? null : o.premium ? 'logo' : 'arrows',
      fragile: o.fragile,
    }),
    roughness: 0.92,
  });
  const plainMat = new THREE.MeshStandardMaterial({
    map: cardboardTexture(o.seed + 1, { reused: false, print: null }),
    roughness: 0.92,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    map: cardboardTexture(o.seed + 2, { shade: 1 }),
    roughness: 0.95,
  });
  const mats = [plainMat, plainMat, plainMat, innerMat, wallMat, plainMat]; // +x −x +y −y +z −z
  const hit: THREE.Object3D[] = [];
  const add = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    hit.push(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(W, t, D), plainMat, 0, t / 2, 0);
  const front = new THREE.BoxGeometry(W, H, t, seg, seg, 1);
  const back = new THREE.BoxGeometry(W, H, t, seg, seg, 1);
  const left = new THREE.BoxGeometry(t, H, D - 2 * t, 1, seg, seg);
  const right = new THREE.BoxGeometry(t, H, D - 2 * t, 1, seg, seg);
  if (spec.crushed) {
    const s = Math.min(W, H, D);
    dent(front, new THREE.Vector3(r.chance(0.5) ? W / 2 : -W / 2, H / 2, 0), s * 0.55, -s * 0.08, new THREE.Vector3(0, -0.4, -1).normalize());
    dent(left, new THREE.Vector3(0, H / 2, r.float(-D / 3, D / 3)), s * 0.4, s * 0.05, new THREE.Vector3(1, -0.3, 0).normalize());
  }
  add(front, mats, 0, H / 2, D / 2 - t / 2);
  add(back, [plainMat, plainMat, plainMat, plainMat, innerMat, plainMat], 0, H / 2, -D / 2 + t / 2);
  add(left, [plainMat, plainMat, plainMat, plainMat, plainMat, plainMat], -W / 2 + t / 2, H / 2, 0);
  add(right, [plainMat, plainMat, plainMat, plainMat, plainMat, plainMat], W / 2 - t / 2, H / 2, 0);

  // flaps: minor (left/right, underneath) and major (front/back, on top, meeting at z=0)
  const flaps: Flap[] = [];
  const Lmaj = D / 2;
  const Lmin = Math.min(W / 2, D / 2) * 0.92;
  const flapGeo = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z, seg, 1, seg);
  const mkFlap = (px: number, pz: number, axis: 'x' | 'z', geo: THREE.BufferGeometry, off: THREE.Vector3, open: number, order: number, top: THREE.Material): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(px, H, pz);
    const mesh = new THREE.Mesh(geo, [plainMat, plainMat, top, innerMat, plainMat, plainMat]);
    mesh.position.copy(off);
    mesh.castShadow = mesh.receiveShadow = true;
    pivot.add(mesh);
    root.add(pivot);
    hit.push(mesh);
    flaps.push({ pivot, axis, open, order });
    return pivot;
  };
  const openA = 2.25 + r.float(-0.12, 0.08);
  mkFlap(-W / 2 + t / 2, 0, 'z', flapGeo(Lmin, t, D - 2 * t), new THREE.Vector3(Lmin / 2, t / 2, 0), openA * 0.95, 1, plainMat);
  mkFlap(W / 2 - t / 2, 0, 'z', flapGeo(Lmin, t, D - 2 * t), new THREE.Vector3(-Lmin / 2, t / 2, 0), -openA * 0.95, 1, plainMat);
  const topMat = new THREE.MeshStandardMaterial({
    map: cardboardTexture(o.seed + 3, { reused: spec.reused }),
    roughness: 0.9,
  });
  const frontFlap = mkFlap(0, D / 2 - t / 2, 'x', flapGeo(W, t, Lmaj), new THREE.Vector3(0, t * 1.5, -Lmaj / 2), openA, 0, topMat);
  mkFlap(0, -D / 2 + t / 2, 'x', flapGeo(W, t, Lmaj), new THREE.Vector3(0, t * 1.5, Lmaj / 2), -openA, 0, topMat);
  if (spec.crushed) {
    for (const f of flaps) f.pivot.rotation[f.axis] = r.float(-0.03, 0.03);
  }
  // shipping label on the front major flap
  const label = labelMesh(o, W, Lmaj);
  label.position.set(r.float(-0.1, 0.1) * W, t * 2 + 0.0005, -Lmaj / 2 + r.float(-0.05, 0.05) * Lmaj);
  label.rotation.z = r.float(-0.06, 0.06);
  frontFlap.add(label);

  // tape
  const top = H + t * 2;
  const tapeW = Math.min(0.048, Math.min(W, D) * 0.22);
  const sideLen = Math.min(0.07, H * 0.42);
  const kind: Parameters<typeof tapeTexture>[0] = o.premium ? 'brand' : o.fragile && r.chance(0.5) ? 'fragile' : 'plain';
  const mat = tapeMaterial(kind);
  const tapes: PeelTape[] = [];
  const nx = new THREE.Vector3(-1, 0, 0);
  const px = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const pz = new THREE.Vector3(0, 0, 1);
  const nz = new THREE.Vector3(0, 0, -1);
  const ns = o.quality === 'high' ? 56 : 32;
  // the main seam strip, over the top and down both ends
  tapes.push(
    new PeelTape(
      [
        { p: new THREE.Vector3(-W / 2, H - sideLen, 0), n: nx },
        { p: new THREE.Vector3(-W / 2, top, 0), n: nx },
        { p: new THREE.Vector3(-W / 2, top, 0), n: up },
        { p: new THREE.Vector3(W / 2, top, 0), n: up },
        { p: new THREE.Vector3(W / 2, top, 0), n: px },
        { p: new THREE.Vector3(W / 2, H - sideLen, 0), n: px },
      ],
      tapeW,
      mat,
      ns,
    ),
  );
  for (let i = 1; i < spec.tapeStrips; i++) {
    if (i === 1) {
      // across the seam, front to back
      tapes.push(
        new PeelTape(
          [
            { p: new THREE.Vector3(0, H - sideLen, D / 2), n: pz },
            { p: new THREE.Vector3(0, top, D / 2), n: pz },
            { p: new THREE.Vector3(0, top, D / 2), n: up },
            { p: new THREE.Vector3(0, top, -D / 2), n: up },
            { p: new THREE.Vector3(0, top, -D / 2), n: nz },
            { p: new THREE.Vector3(0, H - sideLen, -D / 2), n: nz },
          ],
          tapeW,
          mat,
          ns,
        ),
      );
    } else {
      // sloppy extra strips at odd angles across the top
      const a = r.float(-0.7, 0.7);
      const half = Math.min(W, D) * 0.48;
      const c = new THREE.Vector3(r.float(-W / 5, W / 5), top + 0.0004 * i, r.float(-D / 5, D / 5));
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      tapes.push(
        new PeelTape(
          [
            { p: c.clone().addScaledVector(dir, -half), n: up },
            { p: c.clone().addScaledVector(dir, half), n: up },
          ],
          tapeW,
          mat,
          Math.round(ns / 2),
        ),
      );
    }
  }
  for (const tp of tapes) root.add(tp.mesh);

  return {
    root,
    spec,
    outer: new THREE.Vector3(W, H, D),
    inner: new THREE.Vector3(W - 2 * t, H - t, D - 2 * t),
    floorY: t,
    flaps,
    tapes,
    opening: 'top',
    cap: null,
    body: null,
    hit,
    dispose: () => {
      root.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const m of [wallMat, plainMat, innerMat, topMat, mat]) m.dispose();
    },
  };
}

/** A padded envelope lying flat; the tear strip runs across one end. */
function buildMailer(spec: PackageSpec, o: ShipperOpts): Shipper {
  const [ow, oh, od] = spec.outer;
  const W = ow * CM;
  const D = oh * CM;
  const T = Math.max(0.012, od * CM);
  const bubble = spec.kind === 'bubble_mailer';
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(W, T, D, 24, 4, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const fx = 1 - Math.abs(x / (W / 2)) ** 8;
    const fz = 1 - Math.abs(z / (D / 2)) ** 8;
    const puff = Math.sqrt(Math.max(0, fx * fz));
    const ny = y > 0 ? (T / 2) * (0.15 + 0.85 * puff) : -(T / 2) * (0.1 + 0.4 * puff);
    pos.setXYZ(i, x, ny + T / 2, z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({
    color: bubble ? '#e7c987' : '#eceff3',
    roughness: bubble ? 0.85 : 0.5,
    clearcoat: bubble ? 0 : 0.4,
    sheen: bubble ? 0 : 0.3,
    map: bubble ? cardboardTexture(o.seed, { shade: -1 }) : null,
  });
  if (bubble) mat.color.set('#f3d89a');
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = body.receiveShadow = true;
  root.add(body);
  const label = labelMesh(o, W, D);
  label.position.set(0, T * 0.98 + 0.001, D * 0.05);
  root.add(label);
  // tear strip along the far end
  // near end (+z, toward the viewer) so the item slides out toward the camera
  const zEnd = D / 2 - Math.min(0.03, D * 0.12);
  const yTop = T * 0.98;
  const strip = new PeelTape(
    [
      {
        p: new THREE.Vector3(-W / 2 + 0.004, yTop * 0.55, zEnd),
        n: new THREE.Vector3(0, 1, 0),
      },
      {
        p: new THREE.Vector3(W / 2 - 0.004, yTop * 0.55, zEnd),
        n: new THREE.Vector3(0, 1, 0),
      },
    ],
    Math.min(0.022, D * 0.12),
    tapeMaterial('pull'),
    40,
  );
  // follow the puffed surface
  root.add(strip.mesh);
  return {
    root,
    spec,
    outer: new THREE.Vector3(W, T, D),
    inner: new THREE.Vector3(W * 0.82, T * 0.8, D * 0.82),
    floorY: T * 0.12,
    flaps: [],
    tapes: [strip],
    opening: 'end',
    cap: null,
    body,
    hit: [body],
    dispose: () => {
      geo.dispose();
      mat.dispose();
      strip.dispose();
      label.geometry.dispose();
    },
  };
}

/** A spiral-wound mailing tube lying along X with a push-in end cap. */
function buildTube(spec: PackageSpec, o: ShipperOpts): Shipper {
  const R = (spec.outer[0] * CM) / 2;
  const L = spec.outer[1] * CM;
  const root = new THREE.Group();
  const tubeMat = new THREE.MeshStandardMaterial({
    map: cardboardTexture(o.seed, { shade: 1 }),
    roughness: 0.85,
  });
  const tubeGeo = new THREE.CylinderGeometry(R, R, L, 40, 1, true);
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.y = R;
  tube.castShadow = tube.receiveShadow = true;
  root.add(tube);
  const capMat = new THREE.MeshStandardMaterial({
    color: '#f4f4f2',
    roughness: 0.4,
  });
  const mkCap = (side: 1 | -1) => {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.02, 40), capMat);
    c.rotation.z = Math.PI / 2;
    c.castShadow = true;
    g.add(c);
    g.position.set(side * (L / 2 + 0.006), R, 0);
    root.add(g);
    return g;
  };
  mkCap(-1);
  const cap = mkCap(1);
  const label = labelMesh(o, L * 0.5, R * 1.6);
  label.position.set(0, R * 2 + 0.001, 0);
  root.add(label);
  return {
    root,
    spec,
    outer: new THREE.Vector3(L, R * 2, R * 2),
    inner: new THREE.Vector3(L * 0.95, R * 1.8, R * 1.8),
    floorY: R * 0.2,
    flaps: [],
    tapes: [],
    opening: 'cap',
    cap,
    body: tube,
    hit: [tube, cap.children[0]],
    dispose: () => {
      tubeGeo.dispose();
      tubeMat.dispose();
      capMat.dispose();
    },
  };
}
