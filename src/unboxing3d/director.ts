import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getItem } from '../catalog';
import type { ItemType } from '../catalog/types';
import { getBot } from '../bots/botGen';
import { packageFor, type PackageSpec } from '../shipping/shipping';
import type { Purchase } from '../store/types';
import { stockRenderSpec } from '../images/photos';
import { renderOnce } from '../render/renderService';
import { Animator, ease } from './animator';
import { sfx } from './audio';
import { buildShipper, type Shipper } from './packaging';
import { buildRetailBox, buildHero, buildRoll, buildAccessory, accessoryList, seedFor, Filler, type Hero, type RetailBox } from './contents';
import { SpriteFx } from './particles';
import { deskTexture, DESK_TILE_M } from './textures';

/*
 * The unboxing director: builds the whole scene for one purchase (package sized from the
 * real item, retail box, filler, the true item) and plays it as a sequence of player-
 * driven steps (cut tape → open flaps → remove packing → lift out → unseal → peel film),
 * ending in an inspection turntable with a flashlight. Pure three.js; the React layer
 * only forwards frames, clicks and the camera.
 */

export interface StepDef {
  id: string;
  cta: string;
  hint: string;
}

export interface DirectorState {
  steps: StepDef[];
  /** index of the next step to run; steps.length = inspecting */
  index: number;
  busy: boolean;
  inspecting: boolean;
  flashlight: boolean;
  spin: boolean;
}

export interface DirectorOpts {
  quality: 'high' | 'balanced';
  reducedMotion: boolean;
  toName: string;
  onReveal: () => void;
}

const FOV = 35;

type Runner = () => Promise<void>;

export class UnboxDirector {
  readonly root = new THREE.Group();
  readonly anim = new Animator();
  /** Grabs the current view as a JPEG. Set by the 3D stage while it's mounted. */
  capture: (() => Promise<Blob | null>) | null = null;
  readonly p: Purchase;
  readonly item: ItemType;
  readonly actual: ItemType;
  readonly spec: PackageSpec;
  readonly shipper: Shipper;
  readonly retail: RetailBox | null;
  readonly filler: Filler | null;
  readonly packed: Hero;
  readonly display: Hero;
  readonly accessories: { name: string; group: THREE.Group }[] = [];
  readonly missing: string[];
  readonly scale: number;
  state: DirectorState;

  private seed: number;
  private S: THREE.Vector3;
  private turntable = new THREE.Group();
  /** the platter itself (scales in); the hero sits on the turntable group, not on this */
  private disc = new THREE.Group();
  private discH: number;
  private TR: number;
  /** resting yaw of the display hero: long items lying along the view axis are turned across it */
  private displayYaw = 0;
  private layFlat = false;
  private runners: Runner[] = [];
  private running: Promise<void> | null = null;
  private listeners = new Set<(s: DirectorState) => void>();
  private dust = new SpriteFx('dust', 180);
  private shards = new SpriteFx('shard', 160);
  private sparks = new SpriteFx('spark', 140);
  private key: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private spot: THREE.SpotLight;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControlsImpl | null = null;
  private opts: DirectorOpts;
  private raycaster = new THREE.Raycaster();
  private disposables: { dispose: () => void }[] = [];
  private arrived = false;
  private revealed = false;
  private boxOpen = false;
  private skipping = false;
  private quietSkip = false;

  constructor(p: Purchase, opts: DirectorOpts) {
    this.p = p;
    this.opts = opts;
    this.anim.speed = opts.reducedMotion ? 0.4 : 1;
    const t = p.truth;
    this.item = getItem(p.itemId);
    this.actual = getItem(t.wrongItemId ?? p.itemId);
    this.seed = seedFor(p);
    const scam = t.scam;
    const packFor = scam === 'bricks' || scam === 'empty' || scam === 'printout' ? this.item : this.actual;
    const pers = getBot(p.sellerId)?.personality;
    const seller = pers === 'premium' || pers === 'honest' || pers === 'flipper' || pers === 'sketchy' || pers === 'scammer' ? pers : 'other';
    const listedNew = p.condition === 'NEW_IN_BOX';
    const newRetail = scam === 'bricks' || scam === 'printout' ? false : scam ? listedNew : t.condition === 'NEW_IN_BOX';
    const spec: PackageSpec = {
      ...packageFor(packFor, { newRetail, seller, seed: this.seed }),
    };
    if (t.missing.includes('original box')) {
      spec.retail = null;
      if (spec.kind === 'shoebox_in_box') spec.kind = 'box';
    }
    // thin things (phones, tablets, laptops, guitars…) ship lying down: lid up, item face-up inside
    const [, ih, idp] = packFor.dims;
    const famP = packFor.recipe.family;
    const thin = idp < ih * 0.45 && famP !== 'screen';
    let boxFlat = false;
    if ((spec.kind === 'box' || spec.kind === 'shoebox_in_box') && thin) {
      spec.outer = [spec.outer[0], spec.outer[2], spec.outer[1]];
      if (spec.retail) spec.retail = [spec.retail[0], spec.retail[2], spec.retail[1]];
      boxFlat = true;
    }
    this.spec = spec;
    const fam = this.actual.recipe.family;
    this.layFlat = boxFlat || spec.kind === 'bubble_mailer' || spec.kind === 'flat_box' || (spec.kind === 'padded_mailer' && fam !== 'garment');

    /* ── package ── */
    this.shipper = buildShipper(spec, {
      seed: this.seed,
      carrier: p.carrier,
      tracking: p.tracking,
      from: p.from.label,
      to: p.to.label,
      toName: opts.toName,
      weightKg: Math.max(0.1, (scam === 'bricks' ? packFor.weight * 1.4 : packFor.weight) + 0.3),
      fragile: packFor.fragility > 0.7,
      premium: seller === 'premium',
      quality: opts.quality,
    });
    this.root.add(this.shipper.root);
    this.disposables.push(this.shipper);

    /* ── retail box ── */
    const sealed = !!spec.retail && (scam ? listedNew : t.condition === 'NEW_IN_BOX');
    this.retail = spec.retail
      ? buildRetailBox(spec.retail, packFor, {
          knockoff: scam === 'knockoff',
          sealed,
          seed: this.seed + 11,
          shoebox: spec.kind === 'shoebox_in_box',
          flat: boxFlat,
        })
      : null;
    if (this.retail) this.disposables.push(this.retail);

    /* ── hero (packed for the box, display for the turntable) ── */
    const sh = this.shipper;
    const cavity = this.retail ? this.retail.size.clone().multiplyScalar(0.94) : sh.inner.clone().multiplyScalar(0.86);
    if (sh.opening === 'cap') {
      this.packed = buildRoll(sh.inner.x * 0.92, (sh.inner.y / 2) * 0.82, this.seed);
      this.display = buildHero(p, this.actual, 'display', opts.quality);
    } else {
      this.packed = buildHero(p, this.actual, 'packed', opts.quality, cavity);
      this.display = this.packed.kind === 'item' ? buildHero(p, this.actual, 'display', opts.quality) : this.packed;
    }
    this.disposables.push(this.packed);
    if (this.display !== this.packed) this.disposables.push(this.display);
    // fit and seat the packed hero
    const pg = this.packed.group;
    if (this.packed.kind !== 'item') this.layFlat = false;
    if (this.packed.kind !== 'none') {
      if (this.layFlat) pg.rotation.x = -Math.PI / 2;
      const eff = this.layFlat ? new THREE.Vector3(this.packed.size.x, this.packed.size.z, this.packed.size.y) : this.packed.size.clone();
      const fit = sh.opening === 'cap' ? 1 : Math.min(1, cavity.x / Math.max(1e-4, eff.x), cavity.y / Math.max(1e-4, eff.y), cavity.z / Math.max(1e-4, eff.z));
      pg.scale.setScalar(fit);
    }
    const contentHolder = this.retail ? this.retail.base : sh.root;
    contentHolder.add(pg);
    if (sh.opening === 'cap') pg.position.set(-sh.inner.x * 0.02, sh.outer.y / 2 - this.packed.size.y / 2, 0);
    else seat(pg, this.retail ? 0.003 : sh.floorY);
    if (sh.opening !== 'top') pg.visible = false; // hidden inside an opaque mailer / tube
    if (this.retail) {
      sh.root.add(this.retail.group);
      this.retail.group.position.set(0, sh.floorY, 0);
    }

    /* ── filler ── */
    const contentSize = this.retail ? this.retail.size.clone() : new THREE.Box3().setFromObject(pg).getSize(new THREE.Vector3());
    this.filler = sh.opening === 'top' && spec.filler !== 'none' ? new Filler(spec.filler, sh.inner, sh.floorY, sh.outer, contentSize, this.seed + 5, opts.quality) : null;
    if (this.filler) {
      sh.root.add(this.filler.group);
      this.disposables.push(this.filler);
    }

    /* ── display spot + turntable ── */
    const dsz = this.display.size;
    const displayR = this.display.kind === 'none' ? 0.06 : Math.max(dsz.x, dsz.z) / 2;
    this.TR = Math.max(0.06, displayR * 1.22 + 0.01);
    this.discH = Math.min(0.03, Math.max(0.008, this.TR * 0.07));
    // a guitar or skateboard lying with its length pointing away from the camera reads as a sliver
    if (this.display.kind === 'item' && dsz.z > dsz.x * 1.45 && dsz.z > dsz.y) this.displayYaw = Math.PI / 2 - 0.32;
    const gap = Math.max(0.05, Math.max(sh.outer.x, sh.outer.z) * 0.12);
    const frontR = Math.max(this.TR, this.retail ? this.retail.size.z / 2 : 0);
    this.S = new THREE.Vector3(0, 0, sh.outer.z / 2 + gap + frontR);
    this.scale = Math.max(0.3, sh.outer.x, sh.outer.y, sh.outer.z, this.S.z + frontR, dsz.y);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(this.TR, this.TR * 1.03, this.discH, 72),
      new THREE.MeshStandardMaterial({
        color: '#2b2e35',
        roughness: 0.55,
        metalness: 0.2,
      }),
    );
    disc.position.y = this.discH / 2;
    disc.receiveShadow = disc.castShadow = true;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(this.TR * 1.01, this.discH * 0.18, 8, 96),
      new THREE.MeshStandardMaterial({
        color: '#c8ccd4',
        metalness: 1,
        roughness: 0.25,
      }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = this.discH;
    this.disc.add(disc, rim);
    this.disc.scale.setScalar(0.001);
    this.turntable.add(this.disc);
    this.turntable.position.copy(this.S);
    this.turntable.visible = false;
    this.root.add(this.turntable);
    this.disposables.push(disc.geometry, disc.material as THREE.Material, rim.geometry, rim.material as THREE.Material);

    /* ── accessories ── */
    const real = this.display.kind === 'item';
    const acc = real ? accessoryList(this.actual, t.missing) : { included: [], missing: t.missing };
    this.missing = acc.missing;
    acc.included.forEach((name, i) => {
      const g = buildAccessory(name, this.seed + i * 17);
      const n = acc.included.length;
      g.position.set((i - (n - 1) / 2) * Math.max(0.13, this.TR * 0.7), 0, this.S.z + this.TR + 0.07);
      g.rotation.y = (i - 1) * 0.25;
      g.visible = false;
      g.scale.setScalar(0.001);
      this.root.add(g);
      this.accessories.push({ name, group: g });
      this.disposables.push({ dispose: g.userData.dispose });
    });

    /* ── room: table, lights, fx ── */
    const sc = this.scale;
    const tableMap = tableTexture(sc);
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(sc * 16, sc * 16),
      new THREE.MeshStandardMaterial({
        map: tableMap,
        roughness: 0.48,
        metalness: 0,
      }),
    );
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    this.root.add(table);
    this.disposables.push(table.geometry, table.material as THREE.Material, tableMap);
    this.hemi = new THREE.HemisphereLight('#fff8ee', '#5b4636', 0.55);
    this.key = new THREE.DirectionalLight('#fff4e5', 2.4);
    this.key.position.set(sc * 1.1, sc * 2.4, sc * 1.6);
    this.key.target.position.set(0, 0, this.S.z / 2);
    this.key.castShadow = true;
    const sz = opts.quality === 'high' ? 2048 : 1024;
    this.key.shadow.mapSize.set(sz, sz);
    const cam = this.key.shadow.camera;
    cam.left = cam.bottom = -sc * 1.4;
    cam.right = cam.top = sc * 1.4;
    cam.near = sc * 0.2;
    cam.far = sc * 6;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02 * sc;
    const fill = new THREE.DirectionalLight('#dbe7ff', 0.5);
    fill.position.set(-sc * 1.5, sc * 1.2, sc * 0.8);
    this.spot = new THREE.SpotLight('#fff1d6', 0, 0, 0.28, 0.6, 0);
    this.spot.castShadow = false;
    this.root.add(this.hemi, this.key, this.key.target, fill, this.spot, this.spot.target);
    this.root.add(this.dust.points, this.shards.points, this.sparks.points);
    this.disposables.push(this.dust, this.shards, this.sparks);

    if (this.packed.kind === 'printout') void this.loadPrintPhoto();

    /* ── steps ── */
    const steps: StepDef[] = [];
    const add = (s: StepDef, run: Runner) => {
      steps.push(s);
      this.runners.push(run);
    };
    if (sh.opening === 'top') {
      add(
        {
          id: 'tape',
          cta: sh.tapes.length > 1 ? 'Cut the tape' : 'Slice the tape',
          hint: 'Tap the box or press Space',
        },
        () => this.runTape(),
      );
      if (this.filler?.hasFiller) {
        const f = this.filler.kind;
        add(
          {
            id: 'filler',
            cta: f === 'peanuts' ? 'Scoop out the peanuts' : f === 'paper' ? 'Pull out the paper' : 'Unwrap the bubble wrap',
            hint: 'Dig in',
          },
          () => this.runFiller(),
        );
      }
      add(
        {
          id: 'lift',
          cta: this.retail ? 'Lift out the box' : this.packed.kind === 'none' ? 'Look inside' : this.packed.kind === 'bricks' ? 'Lift it out (heavy!)' : 'Lift it out',
          hint: 'Careful now',
        },
        () => this.runLift(),
      );
      if (this.retail?.film)
        add(
          {
            id: 'seal',
            cta: 'Tear off the shrink wrap',
            hint: 'Factory sealed?',
          },
          () => this.runTearFilm(this.retail!.film!, this.retail!.group),
        );
      if (this.retail)
        add(
          {
            id: 'open',
            cta: spec.kind === 'shoebox_in_box' ? 'Lift the lid' : 'Open the box',
            hint: 'Moment of truth',
          },
          () => this.runOpenRetail(),
        );
    } else if (sh.opening === 'end') {
      add({ id: 'strip', cta: 'Pull the tear strip', hint: 'Rip it open' }, () => this.runMailer());
    } else {
      add({ id: 'cap', cta: 'Pop off the end cap', hint: 'Tap the tube' }, () => this.runTubeCap());
      add({ id: 'unroll', cta: 'Unroll it', hint: 'Gently' }, () => this.runUnroll());
    }
    if (this.display.film)
      add(
        {
          id: 'film',
          cta: 'Peel off the protective film',
          hint: 'So satisfying',
        },
        () => this.runTearFilm(this.display.film!, this.display.group, true),
      );
    this.state = {
      steps,
      index: 0,
      busy: false,
      inspecting: false,
      flashlight: false,
      spin: true,
    };
  }

  /* ───────────── wiring ───────────── */

  attach(scene: THREE.Scene, camera: THREE.PerspectiveCamera, controls: OrbitControlsImpl | null): void {
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    camera.fov = FOV;
    camera.near = Math.max(0.002, this.scale * 0.01);
    camera.far = this.scale * 40;
    camera.updateProjectionMatrix();
    scene.background = new THREE.Color('#1c2028');
    scene.fog = new THREE.Fog('#1c2028', this.scale * 4, this.scale * 11);
    if (!this.root.parent) scene.add(this.root);
    if (!this.arrived) void this.frameBox(0);
  }

  subscribe(fn: (s: DirectorState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<DirectorState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  /** Objects that open the next step when clicked. */
  clickTargets(): THREE.Object3D[] {
    const t: THREE.Object3D[] = [this.shipper.root];
    if (this.retail) t.push(this.retail.group);
    if (this.display.kind !== 'none') t.push(this.display.group);
    return t;
  }

  /** Meshes the flashlight can land on. */
  private inspectTargets(): THREE.Object3D[] {
    if (this.display.kind !== 'none') return [this.display.group];
    return this.retail ? [this.retail.base] : [this.shipper.root];
  }

  private sound(fn: () => void): void {
    if (!this.anim.fast) fn();
  }

  /* ───────────── frame loop ───────────── */

  update(dt: number, pointer: THREE.Vector2, viewportH: number): void {
    this.anim.update(dt);
    this.filler?.update(dt);
    const px = viewportH / (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2));
    for (const fx of [this.dust, this.shards, this.sparks]) {
      fx.setScale(px);
      fx.update(dt);
    }
    if (this.state.inspecting && this.state.spin) this.turntable.rotation.y += dt * 0.45;
    if (this.state.flashlight && this.camera) {
      this.raycaster.setFromCamera(pointer, this.camera);
      const hit = this.raycaster.intersectObjects(this.inspectTargets(), true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.name !== 'film');
      const target = hit ? hit.point : this.inspectCenter();
      this.spot.target.position.lerp(target, Math.min(1, dt * 14));
      // a handheld torch slightly above and to the right of the eye
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      this.spot.position
        .copy(this.camera.position)
        .addScaledVector(right, this.scale * 0.04)
        .addScaledVector(this.camera.up, this.scale * 0.03);
    }
  }

  /* ───────────── player controls ───────────── */

  /** Run the next step (no-op while busy). */
  advance(): Promise<void> {
    if (this.running) return this.running;
    if (!this.arrived) return this.arrive();
    if (this.state.index >= this.runners.length) return Promise.resolve();
    const i = this.state.index;
    this.set({ busy: true });
    this.running = (async () => {
      try {
        await this.runners[i]();
      } catch (e) {
        console.warn('[unbox] step failed', e);
      }
      this.running = null;
      this.set({ index: i + 1, busy: false });
      if (i + 1 >= this.runners.length) await this.enterInspect();
    })();
    return this.running;
  }

  /** Jump to the end: finish everything instantly and go to the inspection. */
  async skip(quiet = false): Promise<void> {
    if (this.state.inspecting) return;
    this.skipping = true;
    this.quietSkip = quiet;
    this.anim.fast = true;
    this.anim.flush();
    if (this.running) await this.running;
    if (!this.arrived) await this.arrive();
    while (this.state.index < this.runners.length) await this.advance();
    if (!this.state.inspecting) await this.enterInspect();
    this.anim.fast = false;
    this.skipping = false;
  }

  toggleFlashlight(on = !this.state.flashlight): void {
    if (!this.state.inspecting) return;
    sfx.toggle();
    this.spot.intensity = on ? 7 : 0;
    this.hemi.intensity = on ? 0.05 : 0.55;
    this.key.intensity = on ? 0.12 : 2.4;
    if (this.scene) {
      this.scene.environmentIntensity = on ? 0.08 : 0.6;
      (this.scene.background as THREE.Color).set(on ? '#08090c' : '#1c2028');
      (this.scene.fog as THREE.Fog).color.set(on ? '#08090c' : '#1c2028');
    }
    if (on && this.camera) this.spot.target.position.copy(this.inspectCenter());
    this.set({ flashlight: on });
  }

  toggleSpin(on = !this.state.spin): void {
    this.set({ spin: on });
  }

  resetView(): void {
    if (this.state.inspecting) void this.frameInspect(0.6);
    else this.frameBox(0.6);
  }

  zoom(dir: 1 | -1): void {
    if (!this.camera || !this.controls) return;
    const c = this.controls;
    const off = this.camera.position.clone().sub(c.target);
    const len = THREE.MathUtils.clamp(off.length() * (dir > 0 ? 0.8 : 1.25), c.minDistance, c.maxDistance);
    off.setLength(len);
    const from = this.camera.position.clone();
    const to = c.target.clone().add(off);
    void this.anim.tween(0.25, (k) => {
      this.camera!.position.lerpVectors(from, to, k);
      c.update();
    });
  }

  /* ───────────── camera ───────────── */

  private moveCam(center: THREE.Vector3, radius: number, az: number, el: number, dur: number): Promise<void> {
    const cam = this.camera;
    const c = this.controls;
    if (!cam) return Promise.resolve();
    // fit the sphere in whichever field of view is narrower (portrait phones)
    const vfov = THREE.MathUtils.degToRad(FOV);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (cam.aspect || 1));
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.08;
    const to = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(center);
    const fromP = cam.position.clone();
    const fromT = c ? c.target.clone() : center.clone();
    if (c) {
      c.minDistance = Math.max(radius * 0.9, 0.03);
      c.maxDistance = dist * 3;
    }
    return this.anim.tween(
      dur,
      (k) => {
        cam.position.lerpVectors(fromP, to, k);
        const tg = fromT.clone().lerp(center, k);
        if (c) {
          c.target.copy(tg);
          c.update();
        } else cam.lookAt(tg);
      },
      ease.inOut,
    );
  }

  private frameBox(dur: number, inside = this.boxOpen): Promise<void> {
    const o = this.shipper.outer;
    const r = Math.max(o.length() / 2, 0.08);
    return this.moveCam(new THREE.Vector3(0, o.y * 0.4, 0), r * (inside ? 1.05 : 1), 0.62, inside ? 0.95 : 0.5, dur);
  }

  private inspectCenter(): THREE.Vector3 {
    if (this.display.kind !== 'none') return this.S.clone().add(new THREE.Vector3(0, this.discH + this.display.size.y / 2, 0));
    if (this.retail) return new THREE.Box3().setFromObject(this.retail.base).getCenter(new THREE.Vector3());
    return new THREE.Vector3(0, this.shipper.floorY + this.shipper.inner.y * 0.3, 0);
  }

  private frameInspect(dur: number): Promise<void> {
    const c = this.inspectCenter();
    if (this.display.kind === 'none') {
      const size = this.retail ? this.retail.size : this.shipper.outer;
      return this.moveCam(c, Math.max(size.length() / 2, 0.08) * 1.1, 0.3, 1.28, dur);
    }
    // the hero on its turntable, plus any accessories laid out in front
    const s = this.display.size;
    const box = new THREE.Box3(new THREE.Vector3(this.S.x - this.TR, 0, this.S.z - this.TR), new THREE.Vector3(this.S.x + this.TR, this.discH + s.y, this.S.z + this.TR));
    for (const a of this.accessories) box.expandByPoint(a.group.position.clone().add(new THREE.Vector3(0, 0.02, 0.05)));
    const center = box.getCenter(new THREE.Vector3());
    center.y = Math.max(center.y, this.discH + s.y * 0.42);
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.06);
    return this.moveCam(center, r * 1.12, 0.55, 0.36, dur);
  }

  /* ───────────── steps ───────────── */

  /** The courier drops the box on the table. */
  private arrive(): Promise<void> {
    if (this.running) return this.running;
    this.set({ busy: true });
    const root = this.shipper.root;
    const h0 = this.scale * 1.1;
    this.running = (async () => {
      root.position.y = h0;
      root.rotation.y = -0.35;
      void this.frameBox(1.0);
      await this.anim.tween(
        0.6,
        (k) => {
          root.position.y = h0 * (1 - k);
          root.rotation.y = -0.35 * (1 - k) + 0.04;
        },
        ease.in,
      );
      const w = this.p.truth.scam === 'bricks' ? 2.6 : Math.min(2.5, 0.4 + this.item.weight / 3);
      this.sound(() => sfx.thump(w));
      if (!this.anim.fast) {
        const o = this.shipper.outer;
        this.dust.spawn({
          count: 46,
          origin: new THREE.Vector3(0, 0.01, 0),
          area: new THREE.Vector3(o.x / 2, 0.003, o.z / 2),
          speed: [this.scale * 0.25, this.scale * 0.6],
          flat: true,
          life: [0.8, 1.6],
          size: [this.scale * 0.04, this.scale * 0.09],
          grow: 1.8,
          colors: ['#b8a58c', '#a7957f', '#cbbba5'],
          alpha: 0.45,
          drag: 2.2,
        });
      }
      await this.anim.tween(
        0.3,
        (k) => {
          const s = 1 - Math.sin(k * Math.PI) * 0.06;
          root.scale.set(1 + (1 - s) * 0.5, s, 1 + (1 - s) * 0.5);
        },
        ease.out,
      );
      root.scale.set(1, 1, 1);
      this.arrived = true;
      this.running = null;
      this.set({ busy: false });
    })();
    return this.running;
  }

  private async runTape(): Promise<void> {
    const sh = this.shipper;
    void this.moveCam(new THREE.Vector3(0, sh.outer.y * 0.6, 0), Math.max(sh.outer.length() / 2, 0.08) * 0.95, 0.4, 0.75, 0.6);
    for (const [i, tp] of sh.tapes.entries()) {
      const dur = THREE.MathUtils.clamp(tp.length * 1.5, 0.45, 1.1);
      this.sound(() => sfx.tape(dur));
      await this.anim.tween(dur, (k) => tp.peel(k), ease.inOut);
      const dir = new THREE.Vector3(i % 2 ? -1 : 1, 0.6, 0.4).normalize();
      void this.anim.tween(0.55, (k) => tp.fly(k, dir), ease.out);
    }
    // flaps: the top (major) pair first, then the minor pair underneath
    for (const order of [0, 1]) {
      const fl = sh.flaps.filter((f) => f.order === order);
      if (!fl.length) continue;
      this.sound(() => {
        sfx.flap(-0.3);
        setTimeout(() => sfx.flap(0.3), 90);
      });
      await Promise.all(
        fl.map((f, j) => {
          const from = f.pivot.rotation[f.axis];
          return this.anim.wait(j * 0.08).then(() => this.anim.tween(0.55, (k) => (f.pivot.rotation[f.axis] = from + (f.open - from) * k), ease.outBack));
        }),
      );
    }
    this.boxOpen = true;
    await this.frameBox(0.6);
  }

  private async runFiller(): Promise<void> {
    const f = this.filler!;
    this.sound(() => sfx.rustle(1.1, f.kind === 'peanuts' ? 'peanuts' : f.kind === 'bubble' ? 'bubble' : 'paper'));
    if (this.anim.fast) {
      f.finish(this.seed);
      return;
    }
    f.start(this.seed);
    await this.anim.wait(f.kind === 'bubble' ? 0.75 : 1.25);
  }

  /** Lift the contents out of the box: a retail box goes onto the table; a bare item goes to the turntable. */
  private async runLift(): Promise<void> {
    const sh = this.shipper;
    if (this.retail) {
      const g = this.retail.group;
      this.root.attach(g);
      const from = g.position.clone();
      const peak = sh.outer.y + this.retail.size.y * 0.25 + 0.02;
      this.sound(() => sfx.whoosh());
      void this.moveCam(
        this.S.clone()
          .multiplyScalar(0.5)
          .setY(sh.outer.y * 0.5),
        Math.max(sh.outer.length() / 2, this.S.z * 0.6),
        0.55,
        0.55,
        1.2,
      );
      await this.anim.tween(0.55, (k) => (g.position.y = from.y + (peak - from.y) * k), ease.out);
      await this.anim.tween(0.6, (k) => {
        g.position.x = from.x + (this.S.x - from.x) * k;
        g.position.z = from.z + (this.S.z - from.z) * k;
      });
      this.filler?.clearArea(this.S.x, this.S.z, Math.hypot(this.retail.size.x, this.retail.size.z) / 2 + 0.01);
      await this.anim.tween(0.45, (k) => (g.position.y = peak * (1 - k)), ease.outBounce);
      this.sound(() => sfx.thump(0.7));
      await this.moveCam(this.S.clone().setY(this.retail.size.y * 0.5), Math.max(this.retail.size.length() / 2, 0.08) * 1.15, 0.5, 0.45, 0.6);
      return;
    }
    if (this.packed.kind === 'none') {
      await this.moveCam(new THREE.Vector3(0, sh.floorY, 0), Math.max(sh.outer.length() / 2, 0.08), 0.3, 1.15, 0.9);
      return;
    }
    await this.toTurntable(this.packed, { peak: sh.outer.y + 0.04 });
  }

  /** Shrink film: crinkle, glinting shards, then it floats off. */
  private async runTearFilm(film: THREE.Mesh, owner: THREE.Object3D, onItem = false): Promise<void> {
    this.sound(() => sfx.crinkle(0.9));
    const box = new THREE.Box3().setFromObject(film);
    const c = box.getCenter(new THREE.Vector3());
    const sz = box.getSize(new THREE.Vector3());
    if (!this.anim.fast)
      this.shards.spawn({
        count: 60,
        origin: c,
        area: sz.clone().multiplyScalar(0.5),
        speed: [this.scale * 0.15, this.scale * 0.45],
        up: 0.4,
        life: [0.5, 1.1],
        size: [this.scale * 0.012, this.scale * 0.03],
        colors: ['#ffffff', '#e6f4ff'],
        alpha: 0.9,
        gravity: this.scale * 0.6,
      });
    const m = film.material as THREE.MeshPhysicalMaterial;
    const o0 = m.opacity;
    const y0 = film.position.y;
    await this.anim.tween(
      0.8,
      (k) => {
        film.scale.setScalar(1 + k * 0.14);
        film.position.y = y0 + k * sz.y * 0.5;
        m.opacity = o0 * (1 - k);
      },
      ease.out,
    );
    film.visible = false;
    void owner;
    if (onItem) this.sound(() => sfx.pop());
  }

  private async runOpenRetail(): Promise<void> {
    const rb = this.retail!;
    const lid = rb.lid;
    const H = rb.size.y;
    const lidMesh = lid.children[0] as THREE.Mesh;
    const lidH = (lidMesh.geometry as THREE.BoxGeometry).parameters.height;
    this.sound(() => sfx.pop());
    await this.anim.tween(0.5, (k) => (lid.position.y = k * lidH * 1.6), ease.out);
    const tx = rb.size.x / 2 + rb.size.x / 2 + Math.max(0.03, rb.size.x * 0.15);
    const ty = lidH - (H - lidH / 2) - lidH / 2 + 0.0005;
    const y1 = lid.position.y;
    this.filler?.clearArea(this.S.x + tx, this.S.z, Math.hypot(rb.size.x, rb.size.z) / 2 + 0.01);
    this.sound(() => sfx.whoosh());
    await this.anim.tween(0.6, (k) => {
      lid.position.x = tx * k;
      lid.position.y = y1 + (ty - y1) * k + Math.sin(k * Math.PI) * lidH;
      lid.rotation.y = k * 0.3;
    });
    this.sound(() => sfx.thump(0.3));
    if (this.packed.kind === 'none') {
      await this.frameInspect(0.8);
      return;
    }
    await this.toTurntable(this.packed, {
      peak: H + this.packed.size.y * 0.35 + 0.02,
      clearRetail: true,
    });
  }

  private async runMailer(): Promise<void> {
    const sh = this.shipper;
    const strip = sh.tapes[0];
    void this.moveCam(new THREE.Vector3(0, sh.outer.y, sh.outer.z * 0.2), Math.max(sh.outer.length() / 2, 0.08), 0.35, 0.7, 0.6);
    this.sound(() => sfx.tape(0.8));
    await this.anim.tween(0.8, (k) => strip.peel(k));
    void this.anim.tween(0.5, (k) => strip.fly(k, new THREE.Vector3(1, 0.5, 0.5).normalize()), ease.out);
    const body = sh.body!;
    await this.anim.tween(0.3, (k) => (body.scale.y = 1 + Math.sin(k * Math.PI) * 0.18));
    if (this.packed.kind === 'none') {
      await this.frameInspect(0.8);
      return;
    }
    const pg = this.packed.group;
    pg.visible = true;
    const z0 = pg.position.z;
    const out = sh.outer.z / 2 + new THREE.Box3().setFromObject(pg).getSize(new THREE.Vector3()).z / 2 + 0.01;
    this.sound(() => sfx.rustle(0.5, 'bubble'));
    await this.anim.tween(0.7, (k) => (pg.position.z = z0 + (out - z0) * k), ease.out);
    await this.toTurntable(this.packed, { peak: sh.outer.y + 0.05 });
  }

  private async runTubeCap(): Promise<void> {
    const sh = this.shipper;
    const cap = sh.cap!;
    void this.moveCam(new THREE.Vector3(sh.outer.x * 0.25, sh.outer.y / 2, 0), Math.max(sh.outer.length() / 2, 0.08) * 0.9, 1.0, 0.45, 0.6);
    this.sound(() => sfx.pop());
    const x0 = cap.position.x;
    const y0 = cap.position.y;
    const z0 = cap.position.z;
    const rCap = sh.outer.y / 2;
    await this.anim.tween(0.6, (k) => {
      cap.position.x = x0 + k * 0.06;
      cap.position.z = z0 + k * (rCap * 2 + 0.06);
      cap.position.y = y0 * (1 - k) + 0.012 * k + Math.sin(k * Math.PI) * 0.07;
      cap.rotation.y = k * 1.2;
      cap.rotation.z = k * (Math.PI / 2);
    });
    this.sound(() => sfx.thump(0.2));
    const pg = this.packed.group;
    pg.visible = true;
    const px0 = pg.position.x;
    this.sound(() => sfx.whoosh());
    await this.anim.tween(0.8, (k) => (pg.position.x = px0 + k * sh.outer.x * 0.7), ease.out);
  }

  private async runUnroll(): Promise<void> {
    const pg = this.packed.group;
    this.root.attach(pg);
    const from = pg.position.clone();
    const s0 = pg.scale.x;
    this.sound(() => sfx.rustle(0.6, 'paper'));
    await this.anim.tween(0.6, (k) => {
      pg.position.lerpVectors(from, this.S, k);
      pg.scale.setScalar(s0 * (1 - k * 0.95));
    });
    pg.visible = false;
    await this.showDisplay(null);
  }

  /** Lift the packed hero up, over the display spot, swap to the display pose and set it on the turntable. */
  private async toTurntable(h: Hero, o: { peak: number; clearRetail?: boolean }): Promise<void> {
    const pg = h.group;
    this.root.attach(pg);
    const from = pg.position.clone();
    const heavy = h.kind === 'bricks';
    this.sound(() => sfx.whoosh());
    void this.moveCam(
      this.S.clone()
        .multiplyScalar(0.6)
        .setY(o.peak * 0.6),
      Math.max(this.shipper.outer.length() / 2, this.S.z * 0.55),
      0.55,
      0.5,
      1.1,
    );
    await this.anim.tween(heavy ? 1.1 : 0.6, (k) => (pg.position.y = from.y + (o.peak - from.y) * k), heavy ? ease.inOut : ease.out);
    if (o.clearRetail && this.retail) {
      const b = this.retail.base;
      const bx0 = b.position.x;
      const dx = -(this.retail.size.x / 2 + this.TR + Math.max(0.03, this.retail.size.x * 0.15));
      this.filler?.clearArea(this.S.x + dx, this.S.z, Math.hypot(this.retail.size.x, this.retail.size.z) / 2 + 0.01);
      void this.anim.tween(0.55, (k) => (b.position.x = bx0 + dx * k));
    }
    await this.anim.tween(0.55, (k) => {
      pg.position.x = from.x + (this.S.x - from.x) * k;
      pg.position.z = from.z + (this.S.z - from.z) * k;
    });
    await this.showDisplay(pg);
  }

  /** Bring in the turntable and settle the display hero on it. */
  private async showDisplay(from: THREE.Object3D | null): Promise<void> {
    const tt = this.turntable;
    const d = this.display.group;
    this.filler?.clearArea(this.S.x, this.S.z, this.TR * 1.08);
    tt.visible = true;
    void this.anim.tween(0.45, (k) => this.disc.scale.setScalar(Math.max(0.001, k)), ease.outBack);
    if (from && from !== d) {
      // swap the packed pose for the display pose at the same spot
      from.updateMatrixWorld();
      const wp = new THREE.Vector3();
      from.getWorldPosition(wp);
      from.visible = false;
      tt.add(d);
      d.position.set(0, wp.y - this.S.y, 0);
      d.rotation.set(this.layFlat ? -Math.PI / 2 : 0, 0, 0);
      d.scale.setScalar(0.85);
    } else if (from === d) {
      tt.attach(d);
    } else {
      tt.add(d);
      d.position.set(0, this.discH, 0);
      d.scale.setScalar(0.001);
    }
    d.visible = true;
    const p0 = d.position.clone();
    const r0 = d.rotation.clone();
    const s0 = d.scale.x;
    const heavy = this.display.kind === 'bricks';
    await this.anim.tween(
      heavy ? 0.9 : 0.7,
      (k) => {
        d.position.set(p0.x * (1 - k), p0.y + (this.discH - p0.y) * k, p0.z * (1 - k));
        d.rotation.set(r0.x * (1 - k), r0.y + (this.displayYaw - r0.y) * k, r0.z * (1 - k));
        d.scale.setScalar(s0 + (1 - s0) * k);
      },
      ease.out,
    );
    this.sound(() => sfx.thump(heavy ? 2.4 : 0.35));
    if (!this.anim.fast)
      this.dust.spawn({
        count: heavy ? 40 : 14,
        origin: this.S.clone().setY(this.discH),
        area: new THREE.Vector3(this.TR * 0.7, 0.002, this.TR * 0.7),
        speed: [this.scale * 0.1, this.scale * 0.3],
        flat: true,
        life: [0.5, 1.1],
        size: [this.scale * 0.03, this.scale * 0.06],
        grow: 1.4,
        colors: ['#c7b8a5'],
        alpha: 0.3,
        drag: 2.5,
      });
    void this.frameInspect(0.8);
  }

  private async enterInspect(): Promise<void> {
    if (this.state.inspecting) return;
    // a player-pressed skip still gets the reveal (camera glide, sound, sparkle); a revisit doesn't
    if (this.skipping && !this.quietSkip) this.anim.fast = false;
    if (this.display.kind !== 'none' && !this.turntable.visible) await this.showDisplay(null);
    for (const a of this.accessories) this.filler?.clearArea(a.group.position.x, a.group.position.z, 0.07);
    await Promise.all(
      this.accessories.map(({ group }, i) =>
        this.anim.wait(i * 0.12).then(() => {
          group.visible = true;
          return this.anim.tween(0.4, (k) => group.scale.setScalar(Math.max(0.001, k)), ease.outBack);
        }),
      ),
    );
    await this.frameInspect(0.7);
    this.set({ inspecting: true });
    if (!this.revealed) {
      this.revealed = true;
      this.opts.onReveal();
    }
  }

  /** Called by the page with the verdict tone once revealed. */
  celebrate(tone: 'good' | 'warn' | 'bad'): void {
    if (this.anim.fast) return;
    sfx.reveal(tone);
    if (tone === 'good') {
      const c = this.inspectCenter();
      this.sparks.spawn({
        count: 70,
        origin: c,
        area: this.display.size.clone().multiplyScalar(0.6),
        speed: [this.scale * 0.05, this.scale * 0.22],
        up: 0.5,
        life: [0.8, 1.6],
        size: [this.scale * 0.03, this.scale * 0.07],
        colors: ['#ffe066', '#ffffff', '#7ee8d8'],
        alpha: 1,
        gravity: -this.scale * 0.05,
        drag: 1.5,
      });
    } else if (tone === 'bad') {
      const c = this.inspectCenter();
      this.dust.spawn({
        count: 24,
        origin: c,
        area: this.display.size.clone().multiplyScalar(0.4),
        speed: [this.scale * 0.04, this.scale * 0.12],
        up: 0.8,
        life: [1, 2],
        size: [this.scale * 0.05, this.scale * 0.1],
        grow: 2,
        colors: ['#5d5f66', '#7a7c82'],
        alpha: 0.35,
        drag: 1,
      });
    }
  }

  private async loadPrintPhoto(): Promise<void> {
    try {
      const blob = await renderOnce({
        ...stockRenderSpec(this.actual.id),
        size: 600,
      });
      if (!blob) return;
      const bmp = await createImageBitmap(blob);
      const tex = new THREE.Texture(bmp as unknown as HTMLImageElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.needsUpdate = true;
      this.packed.group.traverse((x) => {
        const m = x as THREE.Mesh;
        if (m.isMesh) {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.map = tex;
          mat.needsUpdate = true;
        }
      });
      this.disposables.push(tex);
    } catch {
      /* the plain label print stays */
    }
  }

  dispose(): void {
    this.anim.flush();
    this.root.removeFromParent();
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        /* already gone */
      }
    }
    this.listeners.clear();
  }
}

/** Seat an object so its bounding box rests on `floorY`, centred on x/z (parent space at origin). */
function seat(obj: THREE.Object3D, floorY: number): void {
  obj.updateMatrix();
  const parent = obj.parent;
  obj.removeFromParent();
  obj.position.set(0, 0, 0);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, floorY - box.min.y, -c.z);
  parent?.add(obj);
}

function tableTexture(scale: number): THREE.Texture {
  const t = deskTexture().clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set((scale * 16) / DESK_TILE_M, (scale * 16) / DESK_TILE_M);
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
