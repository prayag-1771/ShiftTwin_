/** The live workstation: floor, surfaces, box, worker and dimension lines. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Keyframe, Layout } from "@/contracts/types";
import { Figure, type Bones } from "./figure";
import { blend, makeBones, PICK, PLACE, poseAt, stepAt, toPoses } from "./motion";

export type Surface = "lift" | "conveyor" | "shelf";

export interface StageView {
  frames: Keyframe[];
  layout: Layout;
  statureCm: number;
  /** Where the place point sits around the worker. The worker steps round to
      face it, apart from layout.turn_deg, which is how far the trunk twists. */
  bearingDeg: number;
  pick: Surface;
  place: Surface;
  tone: "before" | "after";
}

export type DimensionName = "pickHeight" | "pickReach" | "placeHeight";
export interface DimensionLabel {
  x: number;
  y: number;
  cm: number;
}

interface Options {
  /** Drag to look around. */
  orbit?: boolean;
  /** Hold one pose, for people who ask for less motion. */
  still?: boolean;
  dimensions?: boolean;
  /** Pixels at the top and bottom that controls cover, so the scene avoids them. */
  inset?: [top: number, bottom: number];
  onDimensions?: (labels: Record<DimensionName, DimensionLabel>) => void;
}

export const BOX = { depth: 0.26, height: 0.22, width: 0.28 };
export const TONES = { before: new THREE.Color("#e8693a"), after: new THREE.Color("#3dae96") };
const rad = THREE.MathUtils.degToRad;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export const steel = new THREE.MeshStandardMaterial({ color: "#6d6758", roughness: 0.55, metalness: 0.25 });
const darkSteel = new THREE.MeshStandardMaterial({ color: "#3d3a31", roughness: 0.6, metalness: 0.2 });
export const wood = new THREE.MeshStandardMaterial({ color: "#a98656", roughness: 0.85 });

export function block(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Cardboard with a strip of tape and two hand holes. */
export function carton(): THREE.Group {
  const group = new THREE.Group();
  const card = new THREE.MeshStandardMaterial({ color: "#c99a5f", roughness: 0.9 });
  const tape = new THREE.MeshStandardMaterial({ color: "#e6d3ac", roughness: 0.6 });
  const hole = new THREE.MeshStandardMaterial({ color: "#4a3820", roughness: 1 });
  group.add(block(BOX.depth, BOX.height, BOX.width, card));
  const strip = block(BOX.depth + 0.002, BOX.height + 0.002, 0.045, tape);
  strip.castShadow = false;
  group.add(strip);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.026, 0.004), hole);
    grip.position.set(0, 0.035, side * (BOX.width / 2 + 0.001));
    group.add(grip);
  }
  return group;
}

/**
 * A surface the box sits on. Its own x axis points away from the worker and it
 * is placed at the box, so only the height has to change when a layout does.
 */
class Station {
  readonly group = new THREE.Group();
  private top = new THREE.Group();
  private spare?: THREE.Group;
  private arms: THREE.Mesh[] = [];
  private posts: THREE.Mesh[] = [];

  /** `flow` is which way a conveyor carries boxes, so that the pick and place
      conveyors never run through each other. */
  constructor(
    readonly kind: Surface,
    private flow: 1 | -1,
  ) {
    this.group.add(this.top);
    const near = -BOX.depth / 2 + 0.01;

    if (kind === "conveyor") {
      const length = 1.9;
      const middle = 0.55 * flow;
      for (const x of [near + 0.012, near + 0.36]) {
        const rail = block(0.024, 0.075, length, steel);
        rail.position.set(x, -0.04, middle);
        this.top.add(rail);
      }
      const roller = new THREE.CylinderGeometry(0.021, 0.021, 0.325, 14);
      const rollers = new THREE.InstancedMesh(roller, steel, 24);
      const turn = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
      for (let i = 0; i < 24; i++) {
        turn.setPosition(near + 0.186, -0.021, middle - length / 2 + 0.05 + i * 0.0783);
        rollers.setMatrixAt(i, turn);
      }
      rollers.castShadow = rollers.receiveShadow = true;
      this.top.add(rollers);
      for (const x of [near + 0.03, near + 0.34])
        for (const z of [middle - 0.82, middle + 0.8]) this.post(x, z, 0.032);
    } else if (kind === "lift") {
      const deck = 0.56;
      for (let i = 0; i < 5; i++) {
        const plank = block(deck, 0.022, 0.054, wood);
        plank.position.set(near + deck / 2, -0.011, -0.122 + i * 0.061);
        this.top.add(plank);
      }
      const frame = block(deck - 0.03, 0.03, 0.27, darkSteel);
      frame.position.set(near + deck / 2, -0.038, 0);
      this.top.add(frame);
      const base = block(deck - 0.1, 0.035, 0.29, darkSteel);
      base.position.set(near + deck / 2 + 0.05, 0.0175, 0);
      this.group.add(base);
      for (const z of [-0.115, 0.115])
        for (const lean of [-1, 1]) {
          const arm = block(1, 0.026, 0.016, steel);
          arm.userData = { lean, x: near + deck / 2 + 0.04, z: z + lean * 0.009 };
          this.arms.push(arm);
          this.group.add(arm);
        }
      this.spare = carton();
      this.spare.position.set(BOX.depth + 0.03, BOX.height / 2, 0);
      this.top.add(this.spare);
    } else {
      const board = block(0.42, 0.028, 0.95, wood);
      board.position.set(near + 0.21, -0.014, -0.1);
      this.top.add(board);
      for (const z of [-0.36, 0.34]) {
        const other = carton();
        other.position.set(0.07, BOX.height / 2, z);
        if (z < 0) this.top.add(other);
      }
      for (const x of [near + 0.03, near + 0.39])
        for (const z of [-0.56, 0.36]) this.post(x, z, 0.03);
    }
  }

  private post(x: number, z: number, size: number) {
    const post = block(size, 1, size, darkSteel);
    post.position.set(x, 0, z);
    this.posts.push(post);
    this.group.add(post);
  }

  set(position: THREE.Vector3, yaw: number) {
    const height = Math.max(0.07, position.y - BOX.height / 2);
    this.group.position.set(position.x, 0, position.z);
    this.group.rotation.y = yaw;
    this.top.position.y = height;
    const reach = this.kind === "shelf" ? height + 0.3 : height - 0.02;
    for (const post of this.posts) {
      post.scale.y = reach;
      post.position.y = reach / 2;
    }
    const gap = Math.max(0.005, height - 0.09);
    const span = 0.44;
    const run = Math.sqrt(Math.max(0.02, span * span - Math.min(gap, span * 0.97) ** 2));
    for (const arm of this.arms) {
      arm.scale.x = Math.hypot(run, gap);
      arm.position.set(arm.userData.x, 0.035 + gap / 2, arm.userData.z);
      arm.rotation.z = Math.atan2(gap, run) * arm.userData.lean;
    }
  }

  /** The box waiting behind the first one. It leaves when it becomes the next. */
  setSpare(size: number) {
    if (!this.spare) return;
    this.spare.visible = size > 0.01;
    this.spare.scale.setScalar(Math.max(0.01, size));
  }

  /** Where the box comes from or goes to, as an offset in world space. */
  travel(yaw: number, amount: number, out: THREE.Vector3): THREE.Vector3 {
    return this.kind === "conveyor"
      ? out.set(0, 0, amount * 1.15 * this.flow).applyAxisAngle(UP, yaw)
      : out.set(amount * (BOX.depth + 0.03), 0, 0).applyAxisAngle(UP, yaw);
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** A drawing-style dimension: a thin line with a tick at each end. */
export class Dimension {
  readonly group = new THREE.Group();
  readonly middle = new THREE.Vector3();
  private line: THREE.Mesh;
  private ends: THREE.Mesh[];

  constructor(material: THREE.Material) {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    this.line = new THREE.Mesh(unit, material);
    this.ends = [0, 1].map(() => new THREE.Mesh(unit, material));
    this.group.add(this.line, ...this.ends);
  }

  set(a: THREE.Vector3, b: THREE.Vector3) {
    const upright = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    const length = Math.max(0.001, a.distanceTo(b));
    this.middle.addVectors(a, b).multiplyScalar(0.5);
    this.line.position.copy(this.middle);
    this.line.scale.set(upright ? 0.006 : length, upright ? length : 0.006, 0.006);
    this.ends[0].position.copy(a);
    this.ends[1].position.copy(b);
    for (const end of this.ends)
      end.scale.set(upright ? 0.09 : 0.006, upright ? 0.006 : 0.02, upright ? 0.006 : 0.1);
  }
}

/** Graph paper that fades out, so the floor has no edge. */
function floorTexture(): THREE.Texture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.strokeStyle = "#ffffff";
  for (let i = 0; i <= 40; i++) {
    const at = (i / 40) * size;
    g.globalAlpha = i % 5 === 0 ? 0.34 : 0.12;
    g.lineWidth = i % 5 === 0 ? 1.8 : 1.2;
    g.beginPath();
    g.moveTo(at, 0);
    g.lineTo(at, size);
    g.moveTo(0, at);
    g.lineTo(size, at);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-in";
  const fade = g.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size / 2);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function studio(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  return renderer;
}

/** Lights and floor. `side` is where the camera stands: 1 for +z, -1 for -z. */
export function room(side: 1 | -1, size = 1): THREE.Object3D[] {
  const key = new THREE.DirectionalLight("#fff1dc", 3.1);
  key.position.set(1.8 * size, 4.2 * size, 2.6 * side * size);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, {
    left: -2.2 * size, right: 2.2 * size, top: 2.6 * size, bottom: -1.6 * size, near: 0.5, far: 10 * size,
  });
  const rim = new THREE.DirectionalLight("#9fd8cb", 1.5);
  rim.position.set(-2.5, 2.4, -3.2 * side);

  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(8 * size, 8 * size),
    new THREE.MeshBasicMaterial({ map: floorTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.001;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(8 * size, 8 * size),
    new THREE.ShadowMaterial({ opacity: 0.5 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.receiveShadow = true;
  return [key, rim, new THREE.HemisphereLight("#f6ecd8", "#2a261d", 1.05), shadow, grid];
}

interface Pose {
  poses: Bones[];
  view: StageView;
}

export class StageScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(27, 1, 0.1, 40);
  private controls?: OrbitControls;
  private figure = new Figure();
  private box = carton();
  private next = carton();
  private pickStation?: Station;
  private placeStation?: Station;
  private dims: Record<DimensionName, Dimension>;
  private dimMaterial = new THREE.MeshBasicMaterial({ color: TONES.before.clone(), toneMapped: false });

  private from?: Pose;
  private to?: Pose;
  private mix = 1;
  private phase = PICK * 0.45;
  private heat = 0;
  private heatGoal = 0;
  private seconds = 0;
  private last = 0;
  private request = 0;
  private visible = true;
  private size = { w: 1, h: 1 };

  /** Seconds for one lift. */
  cycle = 4.4;

  private a = makeBones();
  private b = makeBones();
  private body = makeBones();
  private pickA = new THREE.Vector3();
  private pickB = new THREE.Vector3();
  private t1 = new THREE.Vector3();
  private t2 = new THREE.Vector3();

  constructor(
    private canvas: HTMLCanvasElement,
    private options: Options = {},
  ) {
    this.renderer = studio(canvas);
    this.scene.add(...room(-1), this.figure.group, this.box, this.next);

    this.dims = {
      pickHeight: new Dimension(this.dimMaterial),
      pickReach: new Dimension(this.dimMaterial),
      placeHeight: new Dimension(this.dimMaterial),
    };
    for (const dim of Object.values(this.dims)) {
      dim.group.visible = options.dimensions !== false;
      this.scene.add(dim.group);
    }

    this.camera.position.set(-1.75, 1.95, -4.1);
    if (options.orbit) {
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.enableZoom = false;
      this.controls.enablePan = false;
      this.controls.enableDamping = true;
      this.controls.minPolarAngle = rad(38);
      this.controls.maxPolarAngle = rad(86);
      // A vertical swipe on a phone should still scroll the page.
      canvas.style.touchAction = "pan-y";
    }
    this.resize();
    this.request = requestAnimationFrame(this.tick);
  }

  setView(view: StageView) {
    const next = { poses: toPoses(view.frames), view };
    const { from, to } = this;
    if (!from || !to || this.options.still) {
      this.from = next;
      this.mix = 1;
    } else {
      // Start from what is on screen, even halfway through another change.
      const k = ease(this.mix);
      this.from = {
        poses: from.poses.map((p, i) => blend(makeBones(), p, to.poses[i], k)),
        view: { ...to.view, ...this.mixed(from.view, to.view, k) },
      };
      this.mix = 0;
    }
    if (this.pickStation?.kind !== view.pick) {
      if (this.pickStation) this.scene.remove(this.pickStation.group);
      this.pickStation = new Station(view.pick, -1);
      this.scene.add(this.pickStation.group);
    }
    if (this.placeStation?.kind !== view.place) {
      if (this.placeStation) this.scene.remove(this.placeStation.group);
      this.placeStation = new Station(view.place, 1);
      this.scene.add(this.placeStation.group);
    }
    this.to = next;
  }

  /** Load on the back as a share of the shift limit. */
  setLoad(ratio: number) {
    this.heatGoal = ratio;
    if (this.options.still) this.heat = ratio;
  }

  setVisible(visible: boolean) {
    if (visible && !this.visible) {
      this.last = 0;
      this.request = requestAnimationFrame(this.tick);
    }
    this.visible = visible;
  }

  resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Step back on narrow screens so that the whole station stays in view.
    const [above, below] = this.options.inset ?? [0, 0];
    const free = Math.max(200, h - above - below);
    const back = Math.max(h / free, (1.16 * h) / w);
    const target = new THREE.Vector3(0.06, 0.79, 0.12);
    const offset = this.camera.position.clone().sub(this.controls?.target ?? target);
    this.camera.position.copy(target).add(offset.setLength(4.35 * back));
    this.controls?.target.copy(target);
    this.camera.lookAt(target);
    this.camera.setViewOffset(w, h, 0, (below - above) / 2, w, h);
  }

  dispose() {
    this.visible = false;
    cancelAnimationFrame(this.request);
    this.controls?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.renderer.dispose();
  }

  private mixed(a: StageView, b: StageView, k: number) {
    const lerp = THREE.MathUtils.lerp;
    const layout = Object.fromEntries(
      (Object.keys(b.layout) as (keyof Layout)[]).map((f) => [f, lerp(a.layout[f], b.layout[f], k)]),
    ) as unknown as Layout;
    return {
      layout,
      statureCm: lerp(a.statureCm, b.statureCm, k),
      bearingDeg: lerp(a.bearingDeg, b.bearingDeg, k),
    };
  }

  private tick = (now: number) => {
    if (!this.visible) return;
    this.request = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.seconds += dt;
    if (this.options.still) this.phase = PICK;
    else this.phase = (this.phase + dt / this.cycle) % 1;
    this.mix = Math.min(1, this.mix + dt / 1.5);
    this.heat += (this.heatGoal - this.heat) * Math.min(1, dt * 9);
    this.controls?.update();
    this.draw();
    this.renderer.render(this.scene, this.camera);
  };

  private hands(p: Bones, yaw: number, out: THREE.Vector3) {
    return out.addVectors(p.hand_l, p.hand_r).multiplyScalar(0.5).applyAxisAngle(UP, yaw);
  }

  private draw() {
    const { from, to, pickStation, placeStation } = this;
    if (!from || !to || !pickStation || !placeStation) return;
    const k = ease(this.mix);
    const { layout, statureCm, bearingDeg } = this.mixed(from.view, to.view, k);

    poseAt(this.a, from.poses, this.phase);
    poseAt(this.b, to.poses, this.phase);
    const body = blend(this.body, this.a, this.b, k);

    // The worker steps round to the place point, lifting each foot in turn.
    const round = rad(bearingDeg - layout.turn_deg);
    const step = stepAt(this.phase);
    const yaw = -round * step;
    const stride = Math.sin(step * Math.PI) * Math.min(1, round / 0.6) * 0.05;
    body.ankle_l.y += Math.max(0, Math.sin(step * Math.PI * 2)) * stride;
    body.ankle_r.y += Math.max(0, -Math.sin(step * Math.PI * 2)) * stride;
    this.figure.group.rotation.y = yaw;
    this.figure.setHeat(this.heat);
    this.figure.update(body, statureCm / 100, this.seconds);

    // Surfaces sit exactly where the hands meet the box.
    const pickAt = this.pickA
      .copy(this.hands(from.poses[1], 0, this.t1))
      .lerp(this.hands(to.poses[1], 0, this.t2), k);
    const placeAt = this.pickB
      .copy(this.hands(from.poses[3], -round, this.t1))
      .lerp(this.hands(to.poses[3], -round, this.t2), k);
    const placeYaw = -rad(bearingDeg);
    pickStation.set(pickAt, 0);
    placeStation.set(placeAt, placeYaw);

    if (this.phase < PICK) {
      this.box.position.copy(pickAt);
      this.box.rotation.y = 0;
    } else if (this.phase < PLACE) {
      this.hands(body, yaw, this.box.position);
      const across = this.t1.subVectors(body.hand_r, body.hand_l);
      this.box.rotation.y = yaw + Math.atan2(across.x, across.z);
    } else {
      const away = (this.phase - PLACE) / (1 - PLACE);
      this.box.position.copy(placeAt).add(placeStation.travel(placeYaw, away * away, this.t1));
      this.box.rotation.y = placeYaw;
    }
    const leaving = THREE.MathUtils.clamp((1 - this.phase) / 0.06, 0.001, 1);
    this.box.scale.setScalar(this.phase > PLACE ? leaving : 1);

    // The next box arrives once the hands are out of the way.
    const arrive = THREE.MathUtils.smoothstep(this.phase, 0.62, 0.97);
    this.next.visible = this.phase > 0.6;
    this.next.position.copy(pickAt).add(pickStation.travel(0, 1 - arrive, this.t1));
    this.next.scale.setScalar(
      pickStation.kind === "conveyor"
        ? THREE.MathUtils.clamp((this.phase - 0.6) / 0.06, 0.001, 1)
        : 1,
    );
    pickStation.setSpare(this.next.visible ? 0 : THREE.MathUtils.smoothstep(this.phase, 0, 0.1));
    placeStation.setSpare(0);

    this.drawDimensions(layout, pickAt, placeAt, k);
  }

  private drawDimensions(layout: Layout, pickAt: THREE.Vector3, placeAt: THREE.Vector3, k: number) {
    if (this.options.dimensions === false) return;
    this.dimMaterial.color.lerpColors(TONES[this.from!.view.tone], TONES[this.to!.view.tone], k);
    const front = -0.46;
    const { t1, t2 } = this;
    this.dims.pickHeight.set(t1.set(pickAt.x + 0.3, 0, front), t2.set(pickAt.x + 0.3, pickAt.y, front));
    this.dims.pickReach.set(t1.set(0, 0.004, front), t2.set(pickAt.x, 0.004, front));
    // For a shelf straight ahead, the clear space is behind the worker.
    const ahead = placeAt.x > 0.12;
    const side = ahead ? -0.48 : placeAt.x - 0.5;
    const edge = ahead ? 0 : placeAt.z - 0.2;
    this.dims.placeHeight.set(t1.set(side, 0, edge), t2.set(side, placeAt.y, edge));

    if (!this.options.onDimensions) return;
    const at = (name: DimensionName, cm: number): DimensionLabel => {
      const p = t1.copy(this.dims[name].middle).project(this.camera);
      return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h, cm };
    };
    // A short reach would hide under its own label.
    const below = (label: DimensionLabel) => ({ ...label, y: label.y + 24 });
    this.options.onDimensions({
      pickHeight: at("pickHeight", layout.pick_height_cm),
      pickReach: below(at("pickReach", layout.pick_distance_cm)),
      placeHeight: at("placeHeight", layout.place_height_cm),
    });
  }
}
