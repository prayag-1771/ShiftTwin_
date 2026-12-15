/**
 * Replays a clip in 3D: everyone in it, where they stood, moving as they moved,
 * or as they would at a better layout. The camera stands where the CCTV camera
 * did, so the two can be compared.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Clip, Layout, Movement } from "@/contracts/types";
import { JOINTS } from "./clip";
import { feetOf, middleOf, nearest, planned, stanceAt } from "./clipPlan";
import { Figure, type Bones } from "./figure";
import { blend, makeBones, measure, settle, type Lengths } from "./motion";
import { block, BOX, carton, Dimension, room, steel, studio, TONES, wood } from "./scene";

const UP = new THREE.Vector3(0, 1, 0);
const HATS = ["#e8693a", "#e0a33a", "#d9d2c2"];
const TOUCH = 0.2; // seconds for a box to settle into the hands, or onto a surface
const BENT = THREE.MathUtils.degToRad(75); // the spine is fully lit at this much bend
const CHANGE_SECONDS = 1.5; // from one layout to another

const smooth = (v: number) => THREE.MathUtils.smoothstep(v, 0, 1);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

interface Spot {
  at: THREE.Vector3;
  yaw: number;
}

interface Load {
  mesh: THREE.Group;
  pick: number;
  place: number;
  from: Spot;
  to: Spot;
  /** When it turns up, because the one before it has gone. */
  shows: number;
  /** When it moves along to make room, and by how much. */
  moves: { at: number; by: THREE.Vector3 }[];
}

interface Person {
  movement: Movement;
  figure: Figure;
  /** One pose for each of the movement's seconds: in the clip, where a change of
      layout started from, where it is going, and what is on screen. */
  seen: Bones[];
  from: Bones[];
  goal: Bones[];
  shown: Bones[];
  now: Bones;
  stands: THREE.Group;
  loads: Load[];
  boxSize: number;
}

export type TagName = "pick" | "reach" | "place";

export interface Tag {
  /** Someone's label, or what is being measured. */
  id: string;
  x: number;
  y: number;
}

/** What to show. Everything but the clip itself can change while it plays. */
export interface ClipView {
  /** Each person's better layout. Anyone left out moves as they did in the clip. */
  layouts?: Record<string, Layout>;
  /** Whose distances to draw, and what they are. */
  measured?: { label: string; layout: Layout };
  tone?: "before" | "after";
  /** Back load as a share of the shift limit. Without it the spine shows the bend. */
  loads?: Record<string, number>;
  speed?: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Arms and legs don't change length, however the camera saw them. */
function trueLengths(bones: Bones[]): Lengths {
  const all = bones.map(measure);
  const of = (key: keyof Lengths) => median(all.map((l) => l[key]));
  return {
    thigh: of("thigh"), shank: of("shank"), upper: of("upper"),
    lower: of("lower"), forearmShare: of("forearmShare"), trunk: of("trunk"),
  };
}

function bonesOf({ points }: Movement): Bones[] {
  const bones = points.map((row) => {
    const b = makeBones();
    JOINTS.forEach((j, i) => b[j].set(row[i * 3] / 100, row[i * 3 + 1] / 100, row[i * 3 + 2] / 100));
    return b;
  });
  const lengths = trueLengths(bones);
  return bones.map((b) => settle(b, (key) => lengths[key]));
}

/** Where someone is at this second, with a smooth path between the moments we kept. */
function at({ movement: { seconds }, shown, now }: Person, time: number): Bones {
  const next = seconds.findIndex((s) => s > time);
  const i = next < 0 ? seconds.length - 2 : Math.max(0, next - 1);
  const u = THREE.MathUtils.clamp((time - seconds[i]) / (seconds[i + 1] - seconds[i]), 0, 1);
  const [p, a, b, n] = [shown[i - 1] ?? shown[i], shown[i], shown[i + 1], shown[i + 2] ?? shown[i + 1]];
  const curve = (w: number, x: number, y: number, z: number) =>
    x + 0.5 * u * (y - w + u * (2 * w - 5 * x + 4 * y - z + u * (3 * (x - y) + z - w)));
  for (const j of JOINTS)
    now[j].set(
      curve(p[j].x, a[j].x, b[j].x, n[j].x),
      curve(p[j].y, a[j].y, b[j].y, n[j].y),
      curve(p[j].z, a[j].z, b[j].z, n[j].z),
    );
  return now;
}

const facing = (b: Bones) => {
  const across = new THREE.Vector3().subVectors(b.hand_r, b.hand_l);
  return Math.atan2(across.x, across.z);
};

/** Which way boxes move to make room: along the surface, and away from the camera. */
function alongside({ yaw }: Spot): THREE.Vector3 {
  const along = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  return along.z > 0 ? along.negate() : along;
}

export class ClipScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(27, 1, 0.1, 60);
  private controls: OrbitControls;
  private stage = new THREE.Group();
  private people: Person[] = [];
  private view: ClipView = {};
  private mix = 1;
  private length = 1;
  private clock = 0;
  private last = 0;
  private request = 0;
  private visible = true;
  private target = new THREE.Vector3(0, 0.85, 0);
  private width = 2;
  private toneMix = 0;
  private dimMaterial = new THREE.MeshBasicMaterial({ color: TONES.before.clone(), toneMapped: false });
  private dims: Record<TagName, Dimension>;

  constructor(
    private canvas: HTMLCanvasElement,
    private options: {
      still?: boolean;
      /** The clip's own time, or null to keep time here. */
      time: () => number | null;
      onTags: (tags: Tag[]) => void;
    },
  ) {
    this.renderer = studio(canvas);
    this.dims = {
      pick: new Dimension(this.dimMaterial),
      reach: new Dimension(this.dimMaterial),
      place: new Dimension(this.dimMaterial),
    };
    this.scene.add(...room(1, 1.5), this.stage, ...Object.values(this.dims).map((d) => d.group));
    this.camera.position.set(0, 2.7, 5);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableZoom: false,
      enablePan: false,
      enableDamping: true,
      minPolarAngle: THREE.MathUtils.degToRad(38),
      maxPolarAngle: THREE.MathUtils.degToRad(86),
    });
    canvas.style.touchAction = "pan-y"; // a vertical swipe still scrolls the page
    this.request = requestAnimationFrame(this.tick);
  }

  setClip(clip: Clip) {
    this.empty(this.stage);
    const others = clip.people.map((p) => p.label).filter((label) => label !== clip.lift_by);
    this.people = clip.people
      .filter((p) => p.seconds.length > 1)
      .map((p) => this.person(p, HATS[others.indexOf(p.label) + 1]));
    this.length = Math.max(1, ...this.people.map(({ movement: m }) => m.seconds[m.seconds.length - 1]));
    this.aim();
    this.mix = 1;
    for (const person of this.people) this.arrange(person);

    const feet = this.people.flatMap((p) => p.seen.map((b) => feetOf(b)));
    const [low, high] = [Math.min(...feet.map((f) => f.x)), Math.max(...feet.map((f) => f.x))];
    this.target.set((low + high) / 2, 0.82, median(feet.map((f) => f.z)));
    this.width = high - low + 2.1;
    this.resize();
  }

  setView(view: ClipView) {
    const moved = JSON.stringify(view.layouts) !== JSON.stringify(this.view.layouts);
    this.view = view;
    if (!moved) return;
    // Start from what is on screen, even halfway through another change.
    for (const p of this.people) p.from = p.shown;
    this.aim();
    this.mix = this.options.still ? 1 : 0;
    for (const person of this.people) this.arrange(person);
  }

  private person(movement: Movement, hat: string): Person {
    const figure = new Figure(hat);
    const stands = new THREE.Group();
    const seen = bonesOf(movement);
    const boxSize = this.boxSize(movement, seen);
    this.stage.add(figure.group, stands);
    const loads = movement.carries.map((carry) => {
      const mesh = carton();
      this.stage.add(mesh);
      const spot = () => ({ at: new THREE.Vector3(), yaw: 0 });
      return { mesh, ...carry, from: spot(), to: spot(), shows: -1, moves: [] };
    });
    return { movement, figure, seen, from: seen, goal: seen, shown: seen, now: makeBones(), stands, loads, boxSize };
  }

  /** As wide as the hands were apart. The box is the same one at any layout. */
  private boxSize({ seconds, carries }: Movement, seen: Bones[]): number {
    if (!carries.length) return 1;
    const apart = carries.flatMap(({ pick, place }) =>
      [0.3, 0.5, 0.7].map((u) => {
        const b = seen[nearest(seconds, pick + (place - pick) * u)];
        return b.hand_l.distanceTo(b.hand_r);
      }),
    );
    return THREE.MathUtils.clamp(median(apart) / BOX.width, 1, 1.5);
  }

  private aim() {
    for (const p of this.people) {
      const layout = this.view.layouts?.[p.movement.label];
      p.goal = layout ? planned(p.seen, p.movement, layout) : p.seen;
    }
  }

  /** Works out everyone's poses for now, then stands the furniture where their
      hands stop. The surfaces are always exactly where the boxes are. */
  private arrange(person: Person) {
    const k = ease(this.mix);
    person.shown =
      k >= 1 ? person.goal : person.from.map((b, i) => blend(makeBones(), b, person.goal[i], k));
    this.furnish(person);
  }

  private furnish(person: Person) {
    const { movement: { carries }, stands, loads, boxSize: size } = person;
    this.empty(stands);
    if (!carries.length) return;
    const tall = (BOX.height * size) / 2;
    const spot = (time: number): Spot => {
      const b = at(person, time);
      const hands = middleOf(b);
      hands.y = Math.max(tall, hands.y);
      return { at: hands, yaw: facing(b) };
    };
    const picks = carries.map((c) => spot(c.pick));
    const places = carries.map((c) => spot(c.place));
    const feet = feetOf(at(person, carries[0].pick));

    for (const group of [picks, places]) {
      // Boards above one another share posts, like a rack.
      const racks: Spot[][] = [];
      for (const s of group) {
        const rack = racks.find((r) => Math.hypot(r[0].at.x - s.at.x, r[0].at.z - s.at.z) < 0.5);
        if (rack) rack.push(s);
        else racks.push([s]);
      }
      for (const rack of racks) {
        const x = rack.reduce((sum, s) => sum + s.at.x, 0) / rack.length;
        const z = rack.reduce((sum, s) => sum + s.at.z, 0) / rack.length;
        const boards: Spot[][] = [];
        for (const s of rack) {
          s.at.setX(x).setZ(z);
          s.yaw = rack[0].yaw;
          const board = boards.find((b) => Math.abs(b[0].at.y - s.at.y) < 0.2);
          if (board) board.push(s);
          else boards.push([s]);
        }
        const heights = boards.map((board) => {
          const y = board.reduce((sum, s) => sum + s.at.y, 0) / board.length;
          for (const s of board) s.at.y = y;
          return y - tall;
        });
        // Boxes left here move along to make room, so the board is longer that way.
        const left = group === places ? Math.max(...boards.map((board) => board.length)) - 1 : 0;
        const more = alongside(rack[0]).multiplyScalar(left * (BOX.width * size + 0.04));
        this.stand(stands, new THREE.Vector3(x, 0, z), feet, heights, size, more);
      }
    }

    const same = (a: Spot, b: Spot) => a.at.distanceTo(b.at) < 0.01;
    loads.forEach((load, i) => {
      const before = carries.findLastIndex((_, n) => n < i && same(picks[n], picks[i]));
      const along = alongside(places[i]);
      load.from = picks[i];
      load.to = places[i];
      load.shows = before < 0 ? -1 : carries[before].pick + 0.5;
      load.moves = carries
        .filter((_, n) => n > i && same(places[n], places[i]))
        .map((c) => ({ at: c.place - 1, by: along.clone().multiplyScalar(BOX.width * size + 0.04) }));
    });
  }

  /** Boards at these heights on shared posts. Nothing is drawn for the floor. */
  private stand(
    to: THREE.Group,
    spot: THREE.Vector3,
    feet: THREE.Vector3,
    heights: number[],
    size: number,
    more: THREE.Vector3,
  ) {
    const raised = heights.filter((h) => h > 0.06);
    if (!raised.length) return;
    const away = new THREE.Vector3().subVectors(spot, feet).setY(0).normalize();
    const group = new THREE.Group();
    group.position.copy(spot).addScaledVector(away, 0.08);
    group.rotation.y = Math.atan2(-away.z, away.x);
    const deep = BOX.depth * size + 0.16;
    const extra = more.applyAxisAngle(UP, -group.rotation.y).z;
    const wide = BOX.width * size + 0.5 + Math.abs(extra);
    for (const h of raised) {
      const board = block(deep, 0.03, wide, wood);
      board.position.set(0, h - 0.015, extra / 2);
      group.add(board);
    }
    const top = Math.max(...raised);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const post = block(0.03, top, 0.03, steel);
        post.position.set((x * (deep - 0.04)) / 2, top / 2 - 0.02, (extra + z * (wide - 0.04)) / 2);
        group.add(post);
      }
    to.add(group);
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
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const away = Math.max(2.35 / (2 * half), this.width / (2 * half * this.camera.aspect)) + 0.5;
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.camera.position.copy(this.target).add(offset.setLength(away));
    this.controls.target.copy(this.target);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
  }

  private empty(group: THREE.Object3D) {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    group.clear();
  }

  dispose() {
    this.visible = false;
    cancelAnimationFrame(this.request);
    this.controls.dispose();
    this.empty(this.scene);
    this.renderer.dispose();
  }

  private tick = (ms: number) => {
    if (!this.visible) return;
    this.request = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.1, (ms - this.last) / 1000) : 0;
    this.last = ms;
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + dt / CHANGE_SECONDS);
      for (const person of this.people) this.arrange(person);
    }
    const tone = this.view.tone === "after" ? 1 : 0;
    this.toneMix = this.options.still ? tone : this.toneMix + (tone - this.toneMix) * Math.min(1, dt * 5);
    const given = this.options.time();
    if (given !== null) this.clock = given;
    else if (this.options.still) this.clock = this.people[0]?.loads[0]?.pick ?? 0;
    else this.clock = (this.clock + dt * (this.view.speed ?? 1)) % (this.length + 0.4);
    this.controls.update();
    this.draw(Math.min(this.clock, this.length), ms / 1000);
    this.renderer.render(this.scene, this.camera);
  };

  private draw(time: number, seconds: number) {
    const spine = new THREE.Vector3();
    const hips = new THREE.Vector3();
    const tags = this.people.map((person) => {
      const { label, stature_cm } = person.movement;
      const b = at(person, time);
      spine.subVectors(b.neck, b.pelvis);
      person.figure.setHeat(this.view.loads?.[label] ?? spine.angleTo(UP) / BENT);
      hips.subVectors(b.hip_r, b.hip_l);
      person.figure.update(b, stature_cm / 100, seconds, Math.atan2(hips.x, hips.z));
      for (const load of person.loads) this.drawLoad(load, person.boxSize, b, time);
      return this.tag(label, b.head.clone().setY(b.head.y + 0.3));
    });
    this.options.onTags([...tags, ...this.drawDimensions()]);
  }

  private tag(id: string, spot: THREE.Vector3): Tag {
    const p = spot.project(this.camera);
    return {
      id,
      x: ((p.x + 1) / 2) * this.canvas.clientWidth,
      y: ((1 - p.y) / 2) * this.canvas.clientHeight,
    };
  }

  /** The heights and the reach of one person's lift, drawn beside it. */
  private drawDimensions(): Tag[] {
    const { label, layout } = this.view.measured ?? {};
    const person = this.people.find((p) => p.movement.label === label);
    const carry = person?.movement.carries[0];
    for (const dim of Object.values(this.dims)) dim.group.visible = !!carry;
    if (!person || !carry || !layout) return [];
    this.dimMaterial.color.lerpColors(TONES.before, TONES.after, this.toneMix);

    const [pick, place] = [carry.pick, carry.place].map((time) => stanceAt(at(person, time)));
    const turn = Math.abs(Math.atan2(Math.sin(place.yaw - pick.yaw), Math.cos(place.yaw - pick.yaw)));
    const draw = (
      name: TagName,
      { feet, yaw }: typeof pick,
      a: [along: number, up: number],
      b: [along: number, up: number],
    ): Tag => {
      const { group, middle } = this.dims[name];
      const front = Math.cos(yaw) >= 0 ? 0.46 : -0.46; // the side that the camera is on
      this.dims[name].set(new THREE.Vector3(a[0], a[1], front), new THREE.Vector3(b[0], b[1], front));
      group.position.copy(feet);
      group.rotation.y = yaw;
      return this.tag(name, middle.clone().applyAxisAngle(UP, yaw).add(feet));
    };
    const [reach, high, far, low] = [
      layout.pick_distance_cm / 100, layout.pick_height_cm / 100,
      layout.place_distance_cm / 100, layout.place_height_cm / 100,
    ];
    // Straight ahead, the place line would cover the pick line. Behind the worker is clear.
    const side = turn < 0.7 ? -0.42 : far + 0.3;
    return [
      draw("pick", pick, [reach + 0.3, 0], [reach + 0.3, high]),
      draw("reach", pick, [0, 0.004], [reach, 0.004]),
      draw("place", place, [side, 0], [side, low]),
    ];
  }

  private drawLoad({ mesh, pick, place, from, to, shows, moves }: Load, full: number, b: Bones, time: number) {
    const grown = smooth((time - shows) / 0.35);
    mesh.visible = grown > 0.01;
    mesh.scale.setScalar(Math.max(0.01, full * grown));
    const turned = facing(b);
    // Take the shorter way round, because a box looks the same from both ends.
    const turn = (a: number, c: number, u: number) => {
      const gap = ((((c - a) % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2;
      return a + gap * u;
    };
    const hands = middleOf(b);
    hands.y = Math.max((BOX.height * full) / 2, hands.y);
    if (time < place) {
      const held = smooth((time - pick) / TOUCH);
      mesh.position.copy(from.at).lerp(hands, held);
      mesh.rotation.y = turn(from.yaw, turned, held);
      const left = smooth((time - place + TOUCH) / TOUCH);
      mesh.position.lerp(to.at, left);
      mesh.rotation.y = turn(mesh.rotation.y, to.yaw, left);
    } else {
      mesh.position.copy(to.at);
      mesh.rotation.y = to.yaw;
      for (const move of moves) mesh.position.addScaledVector(move.by, smooth((time - move.at) / 0.6));
    }
  }
}
