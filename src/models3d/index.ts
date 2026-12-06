import * as THREE from 'three';
import { Rng, hashInts, WORLD_SEED } from '../lib/rng';
import type { Condition, ItemType } from '../catalog/types';
import { CONDITION_WEAR } from '../catalog/types';
import { Kit, filmTexture, labelTexture } from './kit';
import type { BuildCtx, Builder } from './types';
import * as E from './builders/electronics';
import * as Ls from './builders/lifestyle';
import * as G from './builders/gear';
import * as Cl from './builders/cloth';
import * as Sp from './builders/sports';
import * as Tl from './builders/tools';
import * as Hm from './builders/home';
import * as Pe from './builders/peripherals';
import * as Bg from './builders/bags';
import type { ScamType } from '../sim/types';

const BUILDERS: Record<string, Builder> = {
  phone: E.phone,
  tablet: E.tablet,
  laptop: E.laptop,
  screen: E.screenTv,
  gpu: E.gpu,
  camera: E.camera,
  lens: E.lens,
  headphones: E.headphones,
  earbuds: E.earbuds,
  speaker: E.speaker,
  watch: E.watch,
  drone: E.drone,
  keyboard: E.keyboard,
  mouse: Pe.mouse,
  console: Pe.consoleBox,
  controller: Pe.controller,
  handheld: E.handheld,
  device: E.device,
  sneaker: Ls.sneaker,
  garment: Cl.garment,
  bag: Bg.bag,
  sunglasses: Ls.sunglasses,
  ring: Ls.ring,
  necklace: Ls.necklace,
  bottle: Ls.bottle,
  plush: Ls.plush,
  petbed: Hm.petbed,
  figure: Ls.figure,
  setbox: Ls.setbox,
  cardslab: Ls.cardslab,
  coin: Ls.coin,
  gamecase: Ls.gamecase,
  book: Ls.book,
  vinyl: Ls.vinyl,
  frame: Ls.frame,
  clock: Ls.clock,
  vase: Ls.vase,
  lamp: Hm.lamp,
  pan: Ls.pan,
  appliance: Ls.appliance,
  guitar: G.guitar,
  synth: G.synth,
  pedal: G.pedal,
  drill: G.drill,
  handtool: Tl.handtool,
  wheel: G.wheel,
  autopart: G.autopart,
  ball: G.ball,
  racket: Sp.racket,
  dumbbell: G.dumbbell,
  skateboard: Sp.skateboard,
};

const SCREEN_FAMILIES = new Set(['phone', 'tablet', 'laptop', 'screen', 'watch', 'handheld']);
/** soft goods crease and pill with wear, but don't get knocked-askew "dents" */
const SOFT_FAMILIES = new Set(['garment', 'petbed', 'plush', 'sneaker', 'bag', 'necklace']);

export interface ModelOpts {
  item: ItemType;
  condition: Condition;
  /** extra wear (0..1) on top of the condition, e.g. honest-seller photos vs scam */
  wearOverride?: number;
  /** wrap in shrink film (brand-new items) */
  film?: boolean;
  scam?: ScamType | null;
  broken?: boolean;
  pose?: 'display' | 'packed';
  quality?: 'high' | 'low';
  /** per-unit seed (two used units of the same item look different) */
  unitSeed?: number;
}

export interface BuiltModel {
  group: THREE.Group;
  /** bounding box size in meters */
  size: THREE.Vector3;
  film: THREE.Mesh | null;
  dispose: () => void;
}

/** Build the procedural 3D model for an item in a given condition. Base sits on y=0. */
export function buildItemModel(o: ModelOpts): BuiltModel {
  const item = o.item;
  const rc = item.recipe;
  const unit = o.unitSeed ?? 0;
  const wear = Math.min(1, o.wearOverride ?? CONDITION_WEAR[o.condition]);
  const knockoff = o.scam === 'knockoff';
  const age = Math.max(0, Math.min(1, (2026 - item.year) / 40));
  const seed = hashInts(WORLD_SEED, rc.seed, unit, 0x3d);
  const k = new Kit({ wear, seed, age, quality: o.quality ?? 'high', knockoff });
  const r = new Rng(seed);
  const [w, h, d] = item.dims.map((v) => Math.max(0.002, v / 100));
  const broken = !!o.broken;
  const ctx: BuildCtx = {
    k,
    item,
    rc: knockoff ? { ...rc, primary: shiftColor(rc.primary, seed), accent: shiftColor(rc.accent, seed + 1) } : rc,
    W: w,
    H: h,
    D: d,
    r,
    pose: o.pose ?? 'display',
    screenOn: !broken && o.condition !== 'PARTS',
    cracked: SCREEN_FAMILIES.has(rc.family) ? (broken || o.condition === 'PARTS' ? 0.9 : wear > 0.6 ? 0.45 : 0) : 0,
  };
  const b = BUILDERS[rc.family];
  try {
    if (b) b(ctx);
    else k.box(w, h, d, k.plastic(rc.primary), [0, h / 2, 0], Math.min(w, h, d) * 0.1);
  } catch (e) {
    console.warn('[models3d] builder failed', rc.family, rc.shape, e);
    k.box(w, h, d, k.plastic(rc.primary), [0, h / 2, 0], Math.min(w, h, d) * 0.1);
  }
  // missing small parts on rough units (knobs, keycaps, buttons, laces…)
  if (wear >= 0.4 && k.smallParts.length) {
    const lose = wear >= 0.9 ? 0.35 : wear >= 0.6 ? 0.15 : 0.05;
    for (const p of k.smallParts) if (r.chance(lose)) p.visible = false;
  }
  // knockoffs: slightly wrong proportions
  if (knockoff) k.root.scale.set(0.97, 1.03, 0.96);
  // dents on heavily worn hard goods: a couple of parts knocked slightly askew. Each part
  // pivots about its own centre (tubes, lathes and extrusions keep their vertices in
  // model space, so turning them about their origin would swing them off the body).
  if (wear >= 0.65 && !SOFT_FAMILIES.has(rc.family)) {
    const meshes: THREE.Mesh[] = [];
    k.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) meshes.push(m);
    });
    for (const m of meshes) {
      if (!r.chance(0.08)) continue;
      const g = m.geometry.clone(); // geometries may be shared between meshes
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3());
      g.translate(-c.x, -c.y, -c.z);
      m.geometry = g;
      m.position.add(c.multiply(m.scale).applyQuaternion(m.quaternion));
      m.rotation.z += r.float(-0.05, 0.05);
    }
  }
  const group = new THREE.Group();
  group.add(k.root);
  const box = new THREE.Box3().setFromObject(k.root);
  // normalise: center on x/z, sit on y=0
  const center = box.getCenter(new THREE.Vector3());
  k.root.position.x -= center.x;
  k.root.position.z -= center.z;
  k.root.position.y -= box.min.y;
  const size = box.getSize(new THREE.Vector3());
  let film: THREE.Mesh | null = null;
  if (o.film) {
    film = makeFilm(size);
    group.add(film);
  }
  return {
    group,
    size,
    film,
    dispose: () => {
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        // materials are per-model (textures are shared through the kit cache and kept)
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
      });
    },
  };
}

function shiftColor(hex: string, seed: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const r = new Rng(seed);
  c.setHSL((hsl.h + r.float(-0.04, 0.04) + 1) % 1, Math.min(1, hsl.s * r.float(0.7, 1.25)), Math.min(0.95, Math.max(0.05, hsl.l * r.float(0.85, 1.15))));
  return `#${c.getHexString()}`;
}

/** A crinkled shrink-wrap shell around an object of `size`. */
export function makeFilm(size: THREE.Vector3): THREE.Mesh {
  const pad = Math.max(0.002, Math.min(size.x, size.y, size.z) * 0.03);
  const geo = new THREE.BoxGeometry(size.x + pad * 2, size.y + pad * 2, size.z + pad * 2, 8, 8, 8);
  const pos = geo.attributes.position;
  const r = new Rng(7);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * (1 + r.float(-0.012, 0.012)), pos.getY(i) * (1 + r.float(-0.012, 0.012)), pos.getZ(i) * (1 + r.float(-0.012, 0.012)));
  }
  geo.computeVertexNormals();
  const tex = filmTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.22,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    normalMap: tex,
    normalScale: new THREE.Vector2(0.6, 0.6),
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = size.y / 2;
  m.renderOrder = 2;
  m.name = 'film';
  return m;
}

/* ───────────────────────── scam contents ───────────────────────── */

/** A stack of bricks sized to fill a box (correct weight, wrong item). */
export function buildBricks(size: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const brick = new THREE.Vector3(0.2, 0.055, 0.09);
  const nx = Math.max(1, Math.floor(size.x / brick.x));
  const nz = Math.max(1, Math.floor(size.z / brick.z));
  const ny = Math.max(1, Math.floor(size.y / brick.y));
  const r = new Rng(1234);
  const geo = new THREE.BoxGeometry(Math.min(brick.x, size.x * 0.95), Math.min(brick.y, size.y * 0.9), Math.min(brick.z, size.z * 0.95));
  const mats = ['#9c4a2f', '#a4553a', '#8e3f27', '#b0603f'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
  for (let y = 0; y < Math.min(ny, 4); y++)
    for (let x = 0; x < Math.min(nx, 4); x++)
      for (let z = 0; z < Math.min(nz, 4); z++) {
        const m = new THREE.Mesh(geo, mats[r.int(0, 3)]);
        m.position.set((x - (Math.min(nx, 4) - 1) / 2) * brick.x * 1.02, brick.y / 2 + y * brick.y * 1.02, (z - (Math.min(nz, 4) - 1) / 2) * brick.z * 1.02);
        m.rotation.y = r.float(-0.04, 0.04);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
      }
  return g;
}

/** A sheet of paper with a printed photo of the item on it. */
export function buildPrintout(photo: THREE.Texture | null, item: ItemType): THREE.Group {
  const g = new THREE.Group();
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.216, 0.279, 6, 6),
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: photo ?? labelTexture(item.name, { w: 512, h: 660, bg: '#ffffff', fg: '#333', sub: 'PHOTO OF ITEM' }),
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const pos = (paper.geometry as THREE.PlaneGeometry).attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 12) * 0.004 + Math.cos(pos.getY(i) * 9) * 0.003);
  paper.geometry.computeVertexNormals();
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = 0.004;
  paper.castShadow = paper.receiveShadow = true;
  g.add(paper);
  return g;
}

export { BUILDERS };
