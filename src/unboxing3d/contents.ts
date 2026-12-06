import * as THREE from 'three';
import { Rng, hashInts, hashStr } from '../lib/rng';
import type { ItemType } from '../catalog/types';
import type { Purchase } from '../store/types';
import type { PackageSpec } from '../shipping/shipping';
import { buildItemModel, buildBricks, buildPrintout, makeFilm, type BuiltModel } from '../models3d';
import { misspell } from '../models3d/kit';
import { MISSING } from '../sim/world';
import { retailTexture, bubbleTexture, paperTexture, rollTexture } from './textures';

/*
 * What's inside the package: an optional retail box (sealed in shrink film when new),
 * packing filler (peanuts, crumpled paper or bubble wrap) and the "hero": the item as it
 * really is (true condition, scam, damage), a stack of bricks, a printout, or nothing.
 */

const CM = 0.01;

/* ───────────────────────── retail box ───────────────────────── */

export interface RetailBox {
  group: THREE.Group;
  base: THREE.Group;
  lid: THREE.Group;
  film: THREE.Mesh | null;
  size: THREE.Vector3;
  dispose: () => void;
}

export function buildRetailBox(
  dims: [number, number, number],
  item: ItemType,
  o: {
    knockoff: boolean;
    sealed: boolean;
    seed: number;
    shoebox: boolean;
    flat?: boolean;
  },
): RetailBox {
  const W = dims[0] * CM;
  const H = dims[1] * CM;
  const D = dims[2] * CM;
  const r = new Rng(o.seed);
  const t = Math.min(0.003, Math.min(W, H, D) * 0.02);
  const dark = o.shoebox ? false : r.chance(0.45);
  const brand = o.knockoff ? misspell(item.brand, o.seed) : item.brand;
  const rc = item.recipe;
  const base = {
    brand,
    model: item.model,
    primary: rc.primary,
    accent: o.shoebox ? '#f26a1b' : rc.accent,
    dark,
    knockoff: o.knockoff,
    seed: o.seed,
  };
  const face = (f: 'top' | 'front' | 'side') =>
    new THREE.MeshPhysicalMaterial({
      map: retailTexture({ ...base, face: f }),
      roughness: o.knockoff ? 0.75 : 0.35,
      clearcoat: o.knockoff ? 0 : 0.5,
      clearcoatRoughness: 0.3,
    });
  const plain = new THREE.MeshStandardMaterial({
    color: o.shoebox ? '#f26a1b' : dark ? '#16181d' : '#f2f2ee',
    roughness: 0.5,
  });
  const inside = new THREE.MeshStandardMaterial({
    color: o.shoebox ? '#f7f3ea' : dark ? '#2a2d34' : '#e9e6df',
    roughness: 0.8,
  });
  // a box lying flat shows the product art on its lid; one standing up shows it on the front
  const front = face(o.flat ? 'side' : 'front');
  const side = face('side');
  const top = face(o.flat ? 'front' : 'top');
  const group = new THREE.Group();
  const baseG = new THREE.Group();
  const lidG = new THREE.Group();
  group.add(baseG, lidG);
  const lidH = H * (o.shoebox ? 0.2 : 0.32);
  const baseH = H * 0.985;
  // base: open-top tray
  const bmesh = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    baseG.add(mesh);
    return mesh;
  };
  bmesh(new THREE.BoxGeometry(W, t, D), inside, 0, t / 2, 0);
  bmesh(new THREE.BoxGeometry(W, baseH, t), [plain, plain, plain, plain, front, inside], 0, baseH / 2, D / 2 - t / 2);
  bmesh(new THREE.BoxGeometry(W, baseH, t), [plain, plain, plain, plain, inside, plain], 0, baseH / 2, -D / 2 + t / 2);
  bmesh(new THREE.BoxGeometry(t, baseH, D - 2 * t), [side, inside, plain, plain, plain, plain], W / 2 - t / 2, baseH / 2, 0);
  bmesh(new THREE.BoxGeometry(t, baseH, D - 2 * t), [inside, side, plain, plain, plain, plain], -W / 2 + t / 2, baseH / 2, 0);
  // lid: a telescoping cap that covers the top of the base
  const LW = W + 2 * t;
  const LD = D + 2 * t;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(LW, lidH, LD), [o.shoebox ? plain : side, o.shoebox ? plain : side, top, inside, o.shoebox ? side : plain, plain]);
  lid.castShadow = lid.receiveShadow = true;
  lid.position.y = H - lidH / 2 + t;
  lidG.add(lid);
  let film: THREE.Mesh | null = null;
  if (o.sealed) {
    film = makeFilm(new THREE.Vector3(LW, H + t, LD));
    group.add(film);
  }
  return {
    group,
    base: baseG,
    lid: lidG,
    film,
    size: new THREE.Vector3(LW, H + t, LD),
    dispose: () => {
      group.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const m of [front, side, top, plain, inside]) m.dispose();
      if (film) (film.material as THREE.Material).dispose();
    },
  };
}

/* ───────────────────────── filler ───────────────────────── */

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
  /** flies out when the packing is removed (top layer); the rest stays in the box */
  flies: boolean;
  resting: boolean;
}

/**
 * Packing filler. Peanuts and paper balls are simple rigid particles that burst out of
 * the box and scatter across the table; bubble wrap unwraps and floats away.
 */
export class Filler {
  kind: PackageSpec['filler'];
  group = new THREE.Group();
  private parts: Particle[] = [];
  private inst: THREE.InstancedMesh | null = null;
  private balls: THREE.Mesh[] = [];
  private wrap: THREE.Mesh | null = null;
  private active = false;
  private t = 0;
  private outer: THREE.Vector3;
  private contentTop: number;
  private dummy = new THREE.Object3D();
  private disposables: { dispose: () => void }[] = [];

  constructor(kind: PackageSpec['filler'], inner: THREE.Vector3, floorY: number, outer: THREE.Vector3, content: THREE.Vector3, seed: number, quality: 'high' | 'balanced') {
    this.kind = kind;
    this.outer = outer;
    this.contentTop = floorY + content.y;
    const r = new Rng(seed);
    const top = floorY + inner.y * 0.94;
    const inBox = (p: THREE.Vector3, m: number) => Math.abs(p.x) < content.x / 2 + m && Math.abs(p.z) < content.z / 2 + m && p.y < floorY + content.y + m;
    if (kind === 'peanuts') {
      const geo = new THREE.TorusGeometry(0.0095, 0.0058, 6, 10, Math.PI * 1.15);
      const mat = new THREE.MeshStandardMaterial({
        color: r.chance(0.3) ? '#d9ecd3' : '#f5f3ee',
        roughness: 0.7,
      });
      this.disposables.push(geo, mat);
      const vol = inner.x * inner.z * Math.max(0.01, top - this.contentTop);
      const max = quality === 'high' ? 700 : 320;
      const n = Math.max(40, Math.min(max, Math.round(vol / 0.000014)));
      const side = Math.min(max / 2, Math.round(n * 0.35));
      for (let i = 0; i < n + side; i++) {
        const p = new THREE.Vector3();
        const topLayer = i < n;
        for (let tries = 0; tries < 12; tries++) {
          p.set(
            r.float(-inner.x / 2 + 0.01, inner.x / 2 - 0.01),
            topLayer ? r.float(Math.min(this.contentTop, top - 0.01), top) : r.float(floorY + 0.01, this.contentTop),
            r.float(-inner.z / 2 + 0.01, inner.z / 2 - 0.01),
          );
          if (!inBox(p, 0.006)) break;
        }
        if (inBox(p, 0.004)) continue;
        this.parts.push({
          p,
          v: new THREE.Vector3(),
          rot: new THREE.Euler(r.float(0, 6), r.float(0, 6), r.float(0, 6)),
          spin: new THREE.Vector3(r.float(-9, 9), r.float(-9, 9), r.float(-9, 9)),
          scale: r.float(0.8, 1.2),
          flies: topLayer || r.chance(0.25),
          resting: true,
        });
      }
      this.inst = new THREE.InstancedMesh(geo, mat, this.parts.length);
      this.inst.castShadow = true;
      this.inst.receiveShadow = true;
      const col = new THREE.Color();
      this.parts.forEach((_, i) => this.inst!.setColorAt(i, col.setHSL(0.25, 0.1, r.float(0.86, 0.97))));
      this.group.add(this.inst);
      this.writeInstances();
    } else if (kind === 'paper') {
      const news = r.chance(0.4);
      const mat = new THREE.MeshStandardMaterial({
        map: paperTexture(news ? 'news' : 'kraft', seed),
        roughness: 0.95,
        side: THREE.DoubleSide,
      });
      this.disposables.push(mat);
      const size = Math.max(0.03, Math.min(0.09, Math.min(inner.x, inner.z) * 0.22));
      const n = Math.max(4, Math.min(14, Math.round((inner.x * inner.z) / (size * size * 1.4))));
      for (let i = 0; i < n; i++) {
        const geo = new THREE.IcosahedronGeometry(size * r.float(0.4, 0.6), 2);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const v = new THREE.Vector3();
        for (let k = 0; k < pos.count; k++) {
          v.fromBufferAttribute(pos, k);
          const n2 = 1 + Math.sin(v.x * 140 + i) * 0.12 + Math.cos(v.y * 170 - i) * 0.12 + r.float(-0.12, 0.12);
          v.multiplyScalar(n2);
          v.y *= 0.65;
          pos.setXYZ(k, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        this.disposables.push(geo);
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = m.receiveShadow = true;
        const p = new THREE.Vector3(
          r.float(-inner.x / 2 + size / 2, inner.x / 2 - size / 2),
          Math.min(top - size * 0.3, this.contentTop + size * 0.3),
          r.float(-inner.z / 2 + size / 2, inner.z / 2 - size / 2),
        );
        this.parts.push({
          p,
          v: new THREE.Vector3(),
          rot: new THREE.Euler(r.float(0, 6), r.float(0, 6), r.float(0, 6)),
          spin: new THREE.Vector3(r.float(-4, 4), r.float(-4, 4), r.float(-4, 4)),
          scale: 1,
          flies: true,
          resting: true,
        });
        this.balls.push(m);
        this.group.add(m);
      }
      this.writeBalls();
    } else if (kind === 'bubble') {
      const pad = Math.min(0.02, Math.max(0.006, Math.min(content.x, content.z) * 0.06));
      const geo = new THREE.BoxGeometry(content.x + pad * 2, content.y + pad * 2, content.z + pad * 2, 4, 4, 4);
      const tex = bubbleTexture().clone();
      tex.needsUpdate = true;
      tex.repeat.set(Math.max(1, (content.x + pad * 2) / 0.12), Math.max(1, (content.y + pad * 2) / 0.12));
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        transparent: true,
        opacity: 0.9,
        roughness: 0.15,
        clearcoat: 1,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposables.push(geo, mat, tex);
      this.wrap = new THREE.Mesh(geo, mat);
      this.wrap.position.y = floorY + content.y / 2;
      this.wrap.renderOrder = 3;
      this.group.add(this.wrap);
    }
  }

  get hasFiller(): boolean {
    return this.kind !== 'none' && (this.parts.length > 0 || !!this.wrap);
  }

  /** Kick off the burst: top-layer particles get launched up and outward. */
  start(seed: number): void {
    const r = new Rng(seed);
    const H = this.outer.y;
    const vy0 = Math.sqrt(2 * 9.8 * (H * 0.9 + 0.08));
    for (const pt of this.parts) {
      if (!pt.flies) continue;
      const dir = new THREE.Vector3(pt.p.x, 0, pt.p.z);
      if (dir.lengthSq() < 1e-6) dir.set(r.float(-1, 1), 0, r.float(-1, 1));
      dir.normalize();
      const reach = Math.max(this.outer.x, this.outer.z) * 0.5 + r.float(0.05, 0.25);
      const vy = vy0 * r.float(0.85, 1.25);
      const flight = (2 * vy) / 9.8;
      pt.v.set(dir.x * (reach / flight) * r.float(0.8, 1.3), vy, dir.z * (reach / flight) * r.float(0.8, 1.3));
      pt.resting = false;
    }
    this.active = true;
    this.t = 0;
  }

  /** Advance the simulation (seconds). Returns true while anything still moves. */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.t += dt;
    if (this.wrap) {
      const k = Math.min(1, this.t / 0.7);
      this.wrap.scale.setScalar(1 + k * 0.25);
      this.wrap.position.y += dt * 0.6;
      this.wrap.rotation.y += dt * 1.5;
      (this.wrap.material as THREE.MeshPhysicalMaterial).opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.wrap.visible = false;
        this.active = false;
      }
      return this.active;
    }
    let moving = false;
    const g = 9.8;
    const step = Math.min(dt, 1 / 30);
    for (const pt of this.parts) {
      if (pt.resting) continue;
      pt.v.y -= g * step;
      pt.p.addScaledVector(pt.v, step);
      pt.rot.x += pt.spin.x * step;
      pt.rot.y += pt.spin.y * step;
      pt.rot.z += pt.spin.z * step;
      const inside = Math.abs(pt.p.x) < this.outer.x / 2 && Math.abs(pt.p.z) < this.outer.z / 2;
      const floor = inside ? this.contentTop + 0.006 : 0.006;
      if (pt.p.y < floor && pt.v.y < 0) {
        pt.p.y = floor;
        pt.v.y *= -0.28;
        pt.v.x *= 0.55;
        pt.v.z *= 0.55;
        pt.spin.multiplyScalar(0.5);
        if (Math.abs(pt.v.y) < 0.15) {
          pt.resting = true;
          pt.v.set(0, 0, 0);
        }
      }
      if (!pt.resting) moving = true;
    }
    if (this.inst) this.writeInstances();
    else this.writeBalls();
    if (!moving && this.t > 0.3) this.active = false;
    return moving;
  }

  /** Nudge scattered pieces out of a circle on the table (where something is about to be set down). */
  clearArea(cx: number, cz: number, radius: number): void {
    let moved = false;
    for (const pt of this.parts) {
      if (!pt.resting || pt.p.y > 0.05) continue;
      const dx = pt.p.x - cx;
      const dz = pt.p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= radius) continue;
      const a = d > 1e-4 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2;
      const nr = radius + 0.01 + Math.random() * 0.03;
      pt.p.x = cx + Math.cos(a) * nr;
      pt.p.z = cz + Math.sin(a) * nr;
      moved = true;
    }
    if (!moved) return;
    if (this.inst) this.writeInstances();
    else this.writeBalls();
  }

  /** Jump straight to the end state (skip). */
  finish(seed: number): void {
    if (!this.active) this.start(seed);
    for (let i = 0; i < 240 && this.active; i++) this.update(1 / 30);
    if (this.wrap) this.wrap.visible = false;
  }

  private writeInstances(): void {
    if (!this.inst) return;
    this.parts.forEach((pt, i) => {
      this.dummy.position.copy(pt.p);
      this.dummy.rotation.copy(pt.rot);
      this.dummy.scale.setScalar(pt.scale);
      this.dummy.updateMatrix();
      this.inst!.setMatrixAt(i, this.dummy.matrix);
    });
    this.inst.instanceMatrix.needsUpdate = true;
    this.inst.computeBoundingSphere();
  }

  private writeBalls(): void {
    this.balls.forEach((m, i) => {
      m.position.copy(this.parts[i].p);
      m.rotation.copy(this.parts[i].rot);
    });
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/* ───────────────────────── accessories ───────────────────────── */

const SKIP_ACCESSORY = /original box|some pieces|^case$|^lid$|^stand$/i;

/** Small accessories that ship with the item (cables, chargers, manuals…), minus what's missing. */
export function accessoryList(item: ItemType, missing: string[]): { included: string[]; missing: string[] } {
  const all = (MISSING[item.recipe.family] ?? []).filter((a) => !SKIP_ACCESSORY.test(a));
  return {
    included: all.filter((a) => !missing.includes(a)).slice(0, 3),
    missing,
  };
}

export function buildAccessory(name: string, seed: number): THREE.Group {
  const g = new THREE.Group();
  const r = new Rng(seed);
  const dark = r.chance(0.6);
  const plastic = new THREE.MeshStandardMaterial({
    color: dark ? '#1f2126' : '#f1f1ee',
    roughness: 0.45,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: '#c9ccd2',
    roughness: 0.25,
    metalness: 1,
  });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  const n = name.toLowerCase();
  if (/cable|cord|laces/.test(n)) {
    const thin = /laces/.test(n) ? 0.0018 : 0.0028;
    for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.038 - i * 0.004, thin, 8, 40), plastic, 0, thin + i * thin * 1.6, 0, Math.PI / 2, 0, i * 0.4);
    if (!/laces/.test(n)) add(new THREE.BoxGeometry(0.012, 0.006, 0.02), metal, 0.04, 0.004, 0.0);
  } else if (/charger|power supply|power adapter|dock|battery/.test(n)) {
    const big = /dock/.test(n);
    add(new THREE.BoxGeometry(big ? 0.09 : 0.05, big ? 0.03 : 0.028, big ? 0.06 : 0.05), plastic, 0, big ? 0.015 : 0.014, 0);
    if (/charger|power/.test(n)) {
      add(new THREE.BoxGeometry(0.003, 0.002, 0.016), metal, -0.008, 0.029, 0.024);
      add(new THREE.BoxGeometry(0.003, 0.002, 0.016), metal, 0.008, 0.029, 0.024);
    }
  } else if (/controller|remote|grips/.test(n)) {
    add(new THREE.BoxGeometry(/remote$/.test(n) ? 0.045 : 0.12, 0.02, /remote$/.test(n) ? 0.16 : 0.07), plastic, 0, 0.01, 0);
    for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.005, 0.005, 0.004, 12), metal, -0.02 + i * 0.013, 0.021, -0.01);
  } else if (/manual|instructions|papers/.test(n)) {
    const paper = new THREE.MeshStandardMaterial({
      color: '#f7f6f2',
      roughness: 0.85,
    });
    add(new THREE.BoxGeometry(0.1, 0.004, 0.14), paper, 0, 0.002, 0, 0, r.float(-0.2, 0.2), 0);
  } else if (/carrying case|dust bag/.test(n)) {
    const fab = new THREE.MeshStandardMaterial({
      color: /dust/.test(n) ? '#d9d2c4' : '#2b2f36',
      roughness: 0.9,
    });
    add(new THREE.SphereGeometry(0.08, 24, 12), fab, 0, 0.025, 0);
    g.children[g.children.length - 1].scale.set(1.3, 0.32, 1);
  } else if (/strap/.test(n)) {
    const lea = new THREE.MeshStandardMaterial({
      color: '#3a2a20',
      roughness: 0.7,
    });
    add(new THREE.BoxGeometry(0.22, 0.003, 0.02), lea, 0, 0.0015, 0, 0, 0.3, 0);
  } else if (/cap$|hood/.test(n)) {
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 32), plastic, 0, 0.006, 0);
  } else if (/tips/.test(n)) {
    for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.007 + i * 0.001, 12, 8), plastic, -0.02 + i * 0.02, 0.007, 0);
  } else if (/links/.test(n)) {
    for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.012, 0.004, 0.008), metal, -0.016 + i * 0.016, 0.002, 0);
  } else if (/stylus|arm|tool|puller/.test(n)) {
    add(new THREE.CylinderGeometry(0.0035, 0.0035, /stylus/.test(n) ? 0.15 : 0.08, 12), /stylus/.test(n) ? plastic : metal, 0, 0.0035, 0, 0, 0, Math.PI / 2);
  } else if (/propellers/.test(n)) {
    for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(0.1, 0.002, 0.012), plastic, 0, 0.001 + i * 0.003, i * 0.03, 0, i * 0.7, 0);
  } else {
    add(new THREE.BoxGeometry(0.06, 0.03, 0.04), plastic, 0, 0.015, 0);
  }
  g.userData.dispose = () => {
    g.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  };
  return g;
}

/* ───────────────────────── the hero ───────────────────────── */

export type HeroKind = 'item' | 'bricks' | 'printout' | 'none' | 'roll';

export interface Hero {
  kind: HeroKind;
  group: THREE.Group;
  size: THREE.Vector3;
  film: THREE.Mesh | null;
  dispose: () => void;
}

/** Unit seed shared with listing/inventory renders, so the same unit looks the same everywhere. */
export function unitSeedFor(p: Pick<Purchase, 'itemId' | 'truth'>): number {
  return hashInts(p.truth.wrongItemId ?? p.itemId, 5) % 6;
}

export function buildHero(p: Purchase, actual: ItemType, pose: 'packed' | 'display', quality: 'high' | 'balanced', fit?: THREE.Vector3): Hero {
  const t = p.truth;
  if (t.scam === 'empty')
    return {
      kind: 'none',
      group: new THREE.Group(),
      size: new THREE.Vector3(),
      film: null,
      dispose: () => {},
    };
  if (t.scam === 'bricks') {
    const sz = fit ?? new THREE.Vector3(...actual.dims.map((d) => d * CM));
    const g = buildBricks(new THREE.Vector3(Math.max(0.1, sz.x), Math.max(0.06, sz.y), Math.max(0.09, sz.z)));
    return wrapGroup('bricks', g);
  }
  if (t.scam === 'printout') {
    const g = buildPrintout(null, actual);
    return wrapGroup('printout', g);
  }
  const film = !t.scam && (t.condition === 'NEW_IN_BOX' || t.condition === 'NEW_OTHER');
  const built: BuiltModel = buildItemModel({
    item: actual,
    condition: t.condition,
    scam: t.scam === 'knockoff' ? 'knockoff' : null,
    broken: t.broken,
    pose,
    film,
    quality: quality === 'high' ? 'high' : 'low',
    unitSeed: unitSeedFor(p),
  });
  built.group.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh && m.name !== 'film') m.castShadow = m.receiveShadow = true;
  });
  return {
    kind: 'item',
    group: built.group,
    size: built.size.clone(),
    film: built.film,
    dispose: built.dispose,
  };
}

/** A rolled print for mailing tubes. */
export function buildRoll(length: number, radius: number, seed: number): Hero {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    map: rollTexture(seed),
    roughness: 0.75,
  });
  const geo = new THREE.CylinderGeometry(radius, radius, length, 32, 1, false);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.z = Math.PI / 2;
  m.position.y = radius;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return {
    kind: 'roll',
    group: g,
    size: new THREE.Vector3(length, radius * 2, radius * 2),
    film: null,
    dispose: () => (geo.dispose(), mat.dispose()),
  };
}

function wrapGroup(kind: HeroKind, g: THREE.Group): Hero {
  const box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const outer = new THREE.Group();
  g.position.set(-c.x, -box.min.y, -c.z);
  outer.add(g);
  return {
    kind,
    group: outer,
    size,
    film: null,
    dispose: () =>
      outer.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          for (const mm of Array.isArray(m.material) ? m.material : [m.material]) mm.dispose();
        }
      }),
  };
}

export function seedFor(p: Purchase): number {
  return hashStr(p.id) ^ 0x5bd1e995;
}
