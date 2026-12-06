import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/*
 * Ground-truth ambient occlusion (GTAO) for both the offscreen product photographer and the
 * live unboxing scene: soft darkening in creases, seams, under buttons and where an object
 * meets the surface it rests on.
 *
 *   beauty render → hide glass + wires → GTAO (reads depth + normals, blends over beauty)
 *   → show them again → tone mapping + sRGB
 */

/**
 * Some parts are hidden while the AO pass reads depth and normals, then shown again before
 * the AO is blended over the beauty render:
 * - see-through layers (shrink film, glass, bubble wrap, wear decals), so occlusion darkens
 *   the product's own creases rather than the film wrapped round it;
 * - wire-thin parts (strings, cables, antennae), which alias in the non-multisampled depth
 *   buffer and would sprinkle speckles over everything behind them.
 */
export class AOMask extends Pass {
  scene: THREE.Scene | null = null;
  /** World-space size below which a part counts as wire-thin (0 = keep every solid part). */
  thin = 0;
  constructor(
    private readonly hide: boolean,
    private readonly hidden: THREE.Object3D[],
  ) {
    super();
    this.needsSwap = false;
  }
  render(): void {
    if (!this.hide) {
      for (const o of this.hidden) o.visible = true;
      this.hidden.length = 0;
      return;
    }
    this.scene?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.every((x) => (x.transparent && x.opacity < 0.98) || !x.depthWrite) || this.isThin(m)) {
        m.visible = false;
        this.hidden.push(m);
      }
    });
  }
  private isThin(m: THREE.Mesh): boolean {
    if (this.thin <= 0 || (m as THREE.Mesh & { isInstancedMesh?: boolean }).isInstancedMesh) return false;
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const size = g.boundingBox!.getSize(_v1);
    const scale = m.getWorldScale(_v2);
    const dims = [size.x * Math.abs(scale.x), size.y * Math.abs(scale.y), size.z * Math.abs(scale.z)].sort((a, b) => a - b);
    // thin in two directions (a wire), not just one (a sheet)
    return dims[1] < this.thin;
  }
}
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export interface AOPipeline {
  /** Point the passes at the scene and camera to draw. */
  target(scene: THREE.Scene, camera: THREE.Camera): void;
  /**
   * Occlusion reach in world units (it scales with the subject so a ring and a TV look the
   * same), how many samples, and an optional box outside which nothing is occluded.
   */
  tune(o: { radius: number; samples: number; denoise: number; clip?: THREE.Box3 | null; thin?: number }): void;
  setSize(width: number, height: number, pixelRatio?: number): void;
  render(): void;
  dispose(): void;
}

export function createAOPipeline(renderer: THREE.WebGLRenderer): AOPipeline | null {
  try {
    const scene0 = new THREE.Scene();
    const cam0 = new THREE.PerspectiveCamera();
    // multisampled half-float target: anti-aliased edges, and AO maths without banding
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 }));
    const beauty = new RenderPass(scene0, cam0);
    const hidden: THREE.Object3D[] = [];
    const hide = new AOMask(true, hidden);
    const gtao = new GTAOPass(scene0, cam0, 8, 8);
    gtao.blendIntensity = 0.9;
    const show = new AOMask(false, hidden);
    composer.addPass(beauty);
    composer.addPass(hide);
    composer.addPass(gtao);
    composer.addPass(show);
    composer.addPass(new OutputPass());
    return {
      target(scene, camera) {
        beauty.scene = gtao.scene = hide.scene = scene;
        beauty.camera = gtao.camera = camera;
      },
      tune({ radius, samples, denoise, clip = null, thin = 0 }) {
        gtao.updateGtaoMaterial({ radius, thickness: radius * 1.9, distanceExponent: 1.2, scale: 1.8, samples });
        gtao.updatePdMaterial({ radius: denoise });
        // null switches the clip box off (the bundled typings only list Box3)
        gtao.setSceneClipBox(clip as THREE.Box3);
        hide.thin = thin;
      },
      setSize(width, height, pixelRatio = 1) {
        composer.setPixelRatio(pixelRatio);
        composer.setSize(width, height);
      },
      render() {
        composer.render();
      },
      dispose() {
        composer.dispose();
        gtao.dispose();
      },
    };
  } catch (e) {
    console.warn('[render] ambient occlusion unavailable, rendering without it', e);
    return null;
  }
}

/**
 * True when WebGL runs on a software rasteriser (no GPU acceleration), where full-screen
 * effects every frame would make the scene stutter.
 */
export function isSoftwareGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
