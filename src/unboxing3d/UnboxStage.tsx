import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { UnboxDirector } from './director';
import { audioReady } from './audio';
import { createAOPipeline, isSoftwareGL } from '../render/ao';

/*
 * React Three Fiber glue for the unboxing: a canvas, a locally generated environment map
 * (no HDR downloads), ambient occlusion on capable GPUs, orbit controls, and click/hover
 * hit-testing that forwards to the director. All of the scene logic lives in UnboxDirector.
 */

interface Props {
  director: UnboxDirector;
  quality: 'high' | 'balanced';
  /** start already opened (setting, replay, or a purchase that was unboxed before) */
  startSkipped: boolean;
  onContextLost: () => void;
}

export default function UnboxStage({ director, quality, startSkipped, onContextLost }: Props) {
  // tearing the canvas down also fires "context lost": only a loss while mounted is a real failure
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <Canvas
      shadows
      dpr={quality === 'high' ? [1, 2] : [1, 1.25]}
      camera={{ fov: 35, near: 0.01, far: 100, position: [0.8, 0.6, 1.2] }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          if (alive.current) onContextLost();
        });
      }}
      aria-label="3D unboxing scene"
    >
      <Rig director={director} startSkipped={startSkipped} />
      {quality === 'high' && <AmbientOcclusion director={director} />}
    </Canvas>
  );
}

/**
 * Takes over drawing the frame to add ground-truth ambient occlusion: soft contact shading
 * under the box, in its flaps and folds and around the item. Skipped on software renderers
 * (no GPU), where a full-screen effect every frame would make the scene stutter.
 */
function AmbientOcclusion({ director }: { director: UnboxDirector }) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const ao = useMemo(() => (isSoftwareGL(gl) ? null : createAOPipeline(gl)), [gl]);
  useEffect(() => () => ao?.dispose(), [ao]);
  useEffect(() => {
    if (!ao) return;
    ao.setSize(size.width, size.height, dpr);
    // reach follows the package: a padded mailer and a TV box get the same look
    const radius = THREE.MathUtils.clamp(director.scale * 0.07, 0.02, 0.14);
    ao.tune({ radius, samples: 12, denoise: 6, thin: radius * 0.05 });
  }, [ao, size, dpr, director]);
  // priority 1: after the director's update, and R3F stops drawing the frame itself
  useFrame((st) => {
    if (!ao) return void st.gl.render(st.scene, st.camera);
    ao.target(st.scene, st.camera);
    ao.render();
  }, 1);
  return null;
}

function visibleChain(o: THREE.Object3D): boolean {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible) return false;
  return true;
}

function Rig({ director, startSkipped }: { director: UnboxDirector; startSkipped: boolean }) {
  const { scene, camera, gl } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);

  // screenshots: the drawing buffer isn't preserved between frames, so draw a frame and read
  // it back before the browser presents it (same task)
  useEffect(() => {
    director.capture = () =>
      new Promise<Blob | null>((resolve) => {
        gl.render(scene, camera);
        gl.domElement.toBlob((b) => resolve(b), 'image/jpeg', 0.92);
      });
    return () => {
      director.capture = null;
    };
  }, [director, gl, scene, camera]);

  // image-based lighting from a procedural room (local, no network)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    pmrem.dispose();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    director.attach(scene, camera as THREE.PerspectiveCamera, controls.current);
    audioReady();
    let t: ReturnType<typeof setTimeout> | undefined;
    if (startSkipped) void director.skip(true);
    else t = setTimeout(() => void director.advance(), 300); // the courier drops it off
    return () => {
      if (t) clearTimeout(t);
      director.root.removeFromParent();
    };
  }, [director, scene, camera, startSkipped]);

  useFrame((st, dt) => director.update(Math.min(dt, 0.1), st.pointer, st.size.height));

  // click the package to open it; hover shows it's clickable
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const ndc = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const hits = (e: PointerEvent) => {
      ray.setFromCamera(ndc(e), camera);
      return ray.intersectObjects(director.clickTargets(), true).some((h) => (h.object as THREE.Mesh).isMesh && visibleChain(h.object));
    };
    const canAct = () => !director.state.busy && !director.state.inspecting;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      audioReady();
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved < 6 && canAct() && hits(e)) void director.advance();
    };
    let last = 0;
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - last < 60) return;
      last = now;
      el.style.cursor = director.state.inspecting ? (director.state.flashlight ? 'crosshair' : 'grab') : canAct() && hits(e) ? 'pointer' : 'default';
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointermove', onMove);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointermove', onMove);
    };
  }, [gl, camera, director]);

  return <OrbitControls ref={controls} makeDefault enablePan={false} enableDamping dampingFactor={0.12} maxPolarAngle={Math.PI * 0.495} rotateSpeed={0.7} />;
}
