import * as THREE from 'three';
import { softDotTexture, starTexture } from './textures';

/*
 * A tiny GPU sprite system for the unboxing: cardboard dust when the box lands, glinting
 * shards when shrink film tears, and a sparkle burst on a good reveal. One Points object
 * per effect type, fixed capacity, per-particle size / alpha / colour.
 */

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.001, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * t.rgb, a);
  }
`;

interface P {
  p: THREE.Vector3;
  v: THREE.Vector3;
  life: number;
  age: number;
  size: number;
  grow: number;
  color: THREE.Color;
  alpha: number;
  gravity: number;
  drag: number;
}

export interface SpawnOpts {
  count: number;
  origin: THREE.Vector3;
  /** spawn area half-extent (x, y, z) */
  area?: THREE.Vector3;
  speed: [number, number];
  /** bias of the launch direction: 0 = any, 1 = straight up */
  up?: number;
  /** horizontal-only spray (dust rolling out along the table) */
  flat?: boolean;
  life: [number, number];
  size: [number, number];
  grow?: number;
  colors: string[];
  alpha?: number;
  gravity?: number;
  drag?: number;
}

export class SpriteFx {
  points: THREE.Points;
  private parts: P[] = [];
  private cap: number;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;

  constructor(kind: 'dust' | 'shard' | 'spark', cap = 260) {
    this.cap = cap;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(cap), 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(cap), 1));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(cap * 3), 3));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uMap: { value: kind === 'spark' ? starTexture() : softDotTexture() },
        uScale: { value: 400 },
      },
      transparent: true,
      depthWrite: false,
      blending: kind === 'dust' ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Pixel scale: viewport height (px) × projection factor. */
  setScale(px: number): void {
    this.mat.uniforms.uScale.value = px;
  }

  spawn(o: SpawnOpts): void {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    for (let i = 0; i < o.count; i++) {
      if (this.parts.length >= this.cap) this.parts.shift();
      const dir = new THREE.Vector3(rnd(-1, 1), o.flat ? 0 : rnd(-1, 1), rnd(-1, 1)).normalize();
      if (o.up) dir.lerp(new THREE.Vector3(0, 1, 0), o.up).normalize();
      if (o.flat) dir.y = rnd(0.02, 0.15);
      const p = o.origin.clone();
      if (o.area) p.add(new THREE.Vector3(rnd(-o.area.x, o.area.x), rnd(-o.area.y, o.area.y), rnd(-o.area.z, o.area.z)));
      this.parts.push({
        p,
        v: dir.multiplyScalar(rnd(o.speed[0], o.speed[1])),
        life: rnd(o.life[0], o.life[1]),
        age: 0,
        size: rnd(o.size[0], o.size[1]),
        grow: o.grow ?? 0,
        color: new THREE.Color(o.colors[Math.floor(Math.random() * o.colors.length)]),
        alpha: o.alpha ?? 1,
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 0.5,
      });
    }
  }

  get alive(): number {
    return this.parts.length;
  }

  update(dt: number): void {
    const d = Math.min(dt, 1 / 20);
    this.parts = this.parts.filter((q) => (q.age += d) < q.life);
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const size = this.geo.attributes.aSize as THREE.BufferAttribute;
    const alpha = this.geo.attributes.aAlpha as THREE.BufferAttribute;
    const col = this.geo.attributes.aColor as THREE.BufferAttribute;
    this.parts.forEach((q, i) => {
      q.v.y -= q.gravity * d;
      q.v.multiplyScalar(Math.max(0, 1 - q.drag * d));
      q.p.addScaledVector(q.v, d);
      if (q.p.y < 0.001) {
        q.p.y = 0.001;
        q.v.y = Math.abs(q.v.y) * 0.2;
      }
      const k = q.age / q.life;
      pos.setXYZ(i, q.p.x, q.p.y, q.p.z);
      size.setX(i, q.size * (1 + q.grow * k));
      // ease in quickly, fade out smoothly
      alpha.setX(i, q.alpha * Math.min(1, k * 8) * (1 - k) ** 1.4);
      col.setXYZ(i, q.color.r, q.color.g, q.color.b);
    });
    pos.needsUpdate = size.needsUpdate = alpha.needsUpdate = col.needsUpdate = true;
    this.geo.setDrawRange(0, this.parts.length);
  }

  clear(): void {
    this.parts = [];
    this.geo.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
