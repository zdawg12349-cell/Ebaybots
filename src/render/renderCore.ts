import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getItem } from '../catalog';
import { buildItemModel, buildBricks } from '../models3d';
import { woodTexture } from '../models3d/kit';
import type { RenderSpec, Angle } from './spec';
import { createAOPipeline, type AOPipeline } from './ao';

/*
 * Offscreen product photographer. One hidden WebGL canvas renders every listing photo:
 * the procedural model of the exact unit (with its real wear) on a seamless studio
 * cyclorama, lit by a PMREM room environment plus a soft-shadow key light, with
 * ground-truth ambient occlusion (GTAO) darkening creases, seams and the contact patch.
 */

let renderer: THREE.WebGLRenderer | null = null;
let envTex: THREE.Texture | null = null;
let lost = false;

let studio: AOPipeline | null | undefined;

function getStudio(r: THREE.WebGLRenderer): AOPipeline | null {
  if (studio === undefined) studio = createAOPipeline(r);
  return studio;
}

function getRenderer(): THREE.WebGLRenderer {
  if (renderer && !lost) return renderer;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
  });
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false, powerPreference: 'low-power' });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.setPixelRatio(1);
  const pmrem = new THREE.PMREMGenerator(r);
  envTex = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  pmrem.dispose();
  renderer = r;
  lost = false;
  studio?.dispose();
  studio = undefined;
  return r;
}

export function renderSupported(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const ANGLES: Record<Angle, { az: number; el: number; zoom: number; dx?: number; dy?: number }> = {
  hero: { az: 32, el: 20, zoom: 1 },
  front: { az: 0, el: 8, zoom: 1.02 },
  side: { az: 88, el: 10, zoom: 1.02 },
  back: { az: 200, el: 16, zoom: 1 },
  top: { az: 10, el: 68, zoom: 1.02 },
  detail: { az: -28, el: 26, zoom: 2.1, dx: 0.22, dy: 0.18 },
};

/** A seamless backdrop: floor sweeping up into a back wall (profile extruded along X). */
function cyclorama(width: number, depth: number, height: number, radius: number, mat: THREE.Material): THREE.Mesh {
  const prof: [number, number][] = [];
  const floorN = 6;
  for (let i = 0; i <= floorN; i++) prof.push([depth - (depth - 0) * (i / floorN), 0]);
  const arcN = 16;
  for (let i = 1; i <= arcN; i++) {
    const a = (i / arcN) * (Math.PI / 2);
    prof.push([-Math.sin(a) * radius, radius - Math.cos(a) * radius]);
  }
  const wallN = 4;
  for (let i = 1; i <= wallN; i++) prof.push([-radius, radius + (height - radius) * (i / wallN)]);
  const xs = 2;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let len = 0;
  const lens = [0];
  for (let i = 1; i < prof.length; i++) {
    len += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
    lens.push(len);
  }
  for (let i = 0; i < prof.length; i++) {
    for (let j = 0; j <= xs; j++) {
      const x = -width / 2 + (width * j) / xs;
      pos.push(x, prof[i][1], prof[i][0]);
      uv.push(j / xs, lens[i] / len);
    }
  }
  for (let i = 0; i < prof.length - 1; i++) {
    for (let j = 0; j < xs; j++) {
      const a = i * (xs + 1) + j;
      const b = a + xs + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

interface Stage {
  scene: THREE.Scene;
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  backdrop: THREE.Group;
  dispose: () => void;
}

function buildStage(style: RenderSpec['style'], seed: number): Stage {
  const scene = new THREE.Scene();
  scene.environment = envTex;
  const backdrop = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  if (style === 'home') {
    // a wooden table in front of a painted wall
    const tableMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: woodTexture(['#8a5a36', '#a77446', '#6e4a2f', '#b48a5c'][seed % 4], seed, 0.2), roughness: 0.62 });
    const table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), tableMat);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    const wallMat = new THREE.MeshStandardMaterial({ color: ['#e9e2d6', '#dfe6ea', '#e8dfe6', '#e3e7dc'][seed % 4], roughness: 0.95 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat);
    wall.position.set(0, 0.5, -0.5);
    wall.receiveShadow = true;
    backdrop.add(table, wall);
    disposables.push(table.geometry, tableMat, wall.geometry, wallMat);
  } else {
    const mat = new THREE.MeshStandardMaterial({ color: style === 'dim' ? '#a9a49c' : '#f4f5f7', roughness: style === 'dim' ? 0.8 : 0.92 });
    // wide and tall enough that its edges never enter the frame: the empty background would
    // show as a flat band (it is tone-mapped differently from the lit sweep)
    const cyc = cyclorama(5, 1.6, 2.6, 0.34, mat);
    backdrop.add(cyc);
    disposables.push(cyc.geometry, mat);
  }
  scene.add(backdrop);
  scene.environmentIntensity = style === 'dim' ? 0.32 : style === 'home' ? 0.7 : 0.85;
  scene.background = new THREE.Color(style === 'dim' ? '#5b5751' : style === 'home' ? '#d8d0c3' : '#f4f5f7');

  const key = new THREE.DirectionalLight(style === 'home' ? '#fff0dc' : '#ffffff', style === 'dim' ? 1.1 : 2.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = style === 'dim' ? 2 : 7;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight(style === 'home' ? '#dfe8ff' : '#ffffff', style === 'dim' ? 0.15 : 0.55);
  const rim = new THREE.DirectionalLight('#ffffff', style === 'dim' ? 0.2 : 1.1);
  scene.add(key, key.target, fill, rim);
  return {
    scene,
    key,
    fill,
    rim,
    backdrop,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * Camera distance and aim that fit a bounding box tightly in the frame when viewed from
 * `dir` (unit vector from the target toward the camera). Fits the eight corners rather than
 * a bounding sphere, so long or flat objects fill the photo instead of floating in it.
 */
export function frameBox(box: THREE.Box3, dir: THREE.Vector3, fovDeg: number, aspect: number): { target: THREE.Vector3; dist: number } {
  const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const tanH = tanV * aspect;
  const fwd = dir.clone().negate();
  const worldUp = Math.abs(dir.y) > 0.98 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd, worldUp).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const corners: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const target = box.getCenter(new THREE.Vector3());
  let dist = 0;
  const v = new THREE.Vector3();
  for (let pass = 0; pass < 3; pass++) {
    dist = 0;
    for (const c of corners) {
      v.subVectors(c, target);
      dist = Math.max(dist, v.dot(dir) + Math.max(Math.abs(v.dot(right)) / tanH, Math.abs(v.dot(up)) / tanV));
    }
    // re-centre on the projected extents (perspective makes near corners look bigger)
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const c of corners) {
      v.subVectors(c, target);
      const depth = Math.max(1e-4, dist - v.dot(dir));
      const sx = v.dot(right) / (depth * tanH);
      const sy = v.dot(up) / (depth * tanV);
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    if (Math.abs(mx) < 0.01 && Math.abs(my) < 0.01) break;
    target.addScaledVector(right, mx * dist * tanH * 0.85).addScaledVector(up, my * dist * tanV * 0.85);
  }
  return { target, dist: Math.max(dist, 1e-3) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q));
}

/** Render a group of photos of one physical unit (same model, different angles). */
export async function renderUnit(base: Omit<RenderSpec, 'angle'>, angles: Angle[]): Promise<Blob[]> {
  const r = getRenderer();
  const item = getItem(base.itemId);
  const cond = base.condition;
  let model: { group: THREE.Group; size: THREE.Vector3; dispose: () => void };
  if (base.contents === 'bricks') {
    const s = new THREE.Vector3(item.dims[0] / 100, item.dims[1] / 100, item.dims[2] / 100);
    const g = buildBricks(s);
    const box = new THREE.Box3().setFromObject(g);
    model = { group: g, size: box.getSize(new THREE.Vector3()), dispose: () => g.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose()) };
  } else {
    model = buildItemModel({
      item,
      condition: cond,
      wearOverride: base.wear,
      film: base.film,
      scam: base.scam ?? null,
      broken: base.broken,
      pose: 'display',
      quality: base.size >= 700 ? 'high' : 'low',
      unitSeed: base.unit,
    });
  }
  model.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  const stage = buildStage(base.style, base.unit);
  stage.scene.add(model.group);
  const size = model.size;
  const rad = Math.max(0.01, size.length() / 2);
  const center = new THREE.Vector3(0, size.y / 2, 0);
  // backdrop scale follows the object so tiny rings and big TVs both look right
  const bs = Math.max(rad * 3.2, 0.12);
  stage.backdrop.scale.setScalar(bs);
  // the cyclorama's floor curves up into the wall at its origin: start that curve just
  // behind the object, or the back half of anything lying flat sinks into the wall
  const bboxZ = new THREE.Box3().setFromObject(model.group);
  const behind = Math.min(0, bboxZ.min.z) - Math.max(0.004, rad * 0.06);
  stage.backdrop.position.set(0, 0, base.style === 'home' ? Math.min(-rad * 0.2, behind) : behind);
  if (base.style === 'home') {
    stage.backdrop.children[0].scale.set(2.4, 2.4, 1);
    stage.backdrop.children[1].scale.set(2.4, 1.4, 1);
    stage.backdrop.children[1].position.set(0, 0.7, -0.62);
  }
  const shadowCam = stage.key.shadow.camera;
  const ext = rad * 1.6;
  shadowCam.left = -ext;
  shadowCam.right = ext;
  shadowCam.top = ext;
  shadowCam.bottom = -ext;
  shadowCam.near = rad * 0.1;
  shadowCam.far = rad * 12;
  shadowCam.updateProjectionMatrix();

  const w = base.size;
  const h = Math.round(base.size * (base.aspect ?? 1));
  r.setSize(w, h, false);
  const cam = new THREE.PerspectiveCamera(base.style === 'dim' ? 38 : 30, w / h, 0.001, 100);
  const st = getStudio(r);
  if (st) {
    st.setSize(w, h);
    st.target(stage.scene, cam);
    // occlusion only on and right around the product (its creases and its contact patch on the
    // floor), never on the backdrop's own sweep or edges
    const clip = new THREE.Box3().setFromObject(model.group);
    clip.min.set(clip.min.x - rad * 0.3, -rad * 0.05, clip.min.z - rad * 0.3);
    clip.max.set(clip.max.x + rad * 0.3, clip.max.y + rad * 0.1, clip.max.z + rad * 0.3);
    const big = base.size >= 700;
    st.tune({ radius: rad * 0.32, samples: big ? 16 : 12, denoise: big ? 8 : 5, clip, thin: rad * 0.012 });
  }
  const out: Blob[] = [];
  const type = 'image/webp';
  // flat things (guitars lying down, rackets, necklaces, boards) read better from higher up
  const flat = size.y < 0.2 * Math.max(size.x, size.z);
  const bbox = new THREE.Box3().setFromObject(model.group);
  for (const a of angles) {
    const A = ANGLES[a];
    const az = THREE.MathUtils.degToRad(A.az + ((base.unit % 7) - 3) * 1.5);
    const elDeg = flat && a !== 'top' ? Math.max(A.el, a === 'side' ? 32 : a === 'detail' ? 40 : 46) : A.el;
    const el = THREE.MathUtils.degToRad(elDeg);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const { target, dist: fitDist } = frameBox(bbox, dir, cam.fov, cam.aspect);
    const dist = (fitDist * (base.style === 'dim' ? 1.04 : 1.1)) / A.zoom;
    if (A.dx) target.add(new THREE.Vector3(size.x * A.dx, size.y * (A.dy ?? 0), size.z * 0.25));
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.near = dist / 60;
    cam.far = dist * 30;
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    // lights orbit with the camera so every angle is flattering
    const kAz = az + THREE.MathUtils.degToRad(42);
    stage.key.position.set(Math.sin(kAz) * rad * 4, rad * 5.5, Math.cos(kAz) * rad * 4);
    stage.key.target.position.copy(center);
    stage.fill.position.set(Math.sin(az - 1.4) * rad * 4, rad * 2, Math.cos(az - 1.4) * rad * 4);
    stage.rim.position.set(-Math.sin(az) * rad * 4, rad * 3, -Math.cos(az) * rad * 4);
    if (st) st.render();
    else r.render(stage.scene, cam);
    out.push(await toBlob(r.domElement, type, base.size >= 700 ? 0.9 : 0.84));
  }
  stage.scene.remove(model.group);
  model.dispose();
  stage.dispose();
  return out;
}
