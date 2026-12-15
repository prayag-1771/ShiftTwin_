/**
 * The worker: an artist's lay figure in a hard hat. The spine is the gauge. It
 * fills from the lowest vertebra upwards as load builds over the shift.
 */
import * as THREE from "three";
import type { Joint } from "@/contracts/types";

export type Bones = Record<Joint, THREE.Vector3>;

const UP = new THREE.Vector3(0, 1, 0);
export const VERTEBRAE = 14;

const COOL = new THREE.Color("#3dae96");
const WARM = new THREE.Color("#e0a33a");
const HOT = new THREE.Color("#e8501f");

/** Calm, then amber near the limit, then red past it. */
export function heatColor(ratio: number, out = new THREE.Color()): THREE.Color {
  const r = THREE.MathUtils.clamp(ratio, 0, 1.15);
  return r < 0.6
    ? out.lerpColors(COOL, WARM, THREE.MathUtils.smoothstep(r, 0.25, 0.6))
    : out.lerpColors(WARM, HOT, THREE.MathUtils.smoothstep(r, 0.6, 1));
}

/** A limb one metre long. Its length is set by scaling y. */
function limb(profile: [number, number][], material: THREE.Material): THREE.Mesh {
  const curve = new THREE.SplineCurve(profile.map(([at, r]) => new THREE.Vector2(r, at)));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(curve.getPoints(18), 20), material);
  mesh.castShadow = true;
  return mesh;
}

function ball(radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 18), material);
  mesh.castShadow = true;
  return mesh;
}

function glowTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.35, "rgba(255,255,255,0.35)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export class Figure {
  readonly group = new THREE.Group();

  private body = new THREE.MeshStandardMaterial({ color: "#e7e1d3", roughness: 0.72 });
  private joint = new THREE.MeshStandardMaterial({ color: "#b9b09b", roughness: 0.6 });
  private hat = new THREE.MeshStandardMaterial({ color: "#e8693a", roughness: 0.42 });
  private bones: { mesh: THREE.Mesh; from: Joint; to: Joint }[] = [];
  private balls: { mesh: THREE.Mesh; at: Joint }[] = [];
  private chest: THREE.Mesh;
  private belly: THREE.Mesh;
  private pelvis: THREE.Mesh;
  private head = new THREE.Group();
  private feet: THREE.Mesh[] = [];
  private hands: THREE.Mesh[] = [];
  private spine: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private glow: THREE.Sprite;
  private light = new THREE.PointLight("#e8501f", 0, 1.6, 1.6);

  private heat = 0;

  constructor(hat?: string) {
    if (hat) this.hat.color.set(hat);
    const add = (from: Joint, to: Joint, profile: [number, number][]) => {
      const mesh = limb(profile, this.body);
      this.bones.push({ mesh, from, to });
      this.group.add(mesh);
    };
    const knob = (at: Joint, radius: number) => {
      const mesh = ball(radius, this.joint);
      this.balls.push({ mesh, at });
      this.group.add(mesh);
    };

    for (const s of ["l", "r"] as const) {
      add(`hip_${s}`, `knee_${s}`, [[0, 0.066], [0.2, 0.077], [0.6, 0.06], [0.94, 0.046], [1, 0.043]]);
      add(`knee_${s}`, `ankle_${s}`, [[0, 0.043], [0.26, 0.055], [0.62, 0.039], [0.95, 0.028], [1, 0.028]]);
      add(`shoulder_${s}`, `elbow_${s}`, [[0, 0.044], [0.3, 0.046], [0.75, 0.035], [1, 0.032]]);
      add(`elbow_${s}`, `wrist_${s}`, [[0, 0.033], [0.25, 0.037], [0.75, 0.025], [1, 0.021]]);
      knob(`knee_${s}`, 0.047);
      knob(`elbow_${s}`, 0.036);
      knob(`shoulder_${s}`, 0.054);
      knob(`ankle_${s}`, 0.032);

      const foot = ball(1, this.body);
      foot.scale.set(0.125, 0.04, 0.047);
      const hand = ball(1, this.joint);
      hand.scale.set(0.028, 0.052, 0.034);
      this.feet.push(foot);
      this.hands.push(hand);
      this.group.add(foot, hand);
    }

    this.pelvis = ball(1, this.body);
    this.belly = ball(1, this.body);
    this.chest = ball(1, this.body);
    this.group.add(this.pelvis, this.belly, this.chest);

    const neck = limb([[0, 0.05], [0.5, 0.043], [1, 0.045]], this.joint);
    this.bones.push({ mesh: neck, from: "neck", to: "head" });
    this.group.add(neck);
    add("shoulder_l", "shoulder_r", [[0, 0.042], [0.3, 0.06], [0.5, 0.068], [0.7, 0.06], [1, 0.042]]);

    const skull = ball(1, this.body);
    skull.scale.set(0.094, 0.12, 0.08);
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.111, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      this.hat,
    );
    shell.scale.set(1.04, 0.92, 0.92);
    shell.position.y = 0.032;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.117, 0.121, 0.011, 36), this.hat);
    brim.scale.set(1.17, 1, 0.94);
    brim.position.set(0.018, 0.034, 0);
    const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.0085, 8, 24, Math.PI), this.hat);
    ridge.scale.set(1.04, 0.94, 1);
    ridge.position.y = 0.034;
    for (const part of [shell, brim, ridge]) part.castShadow = true;
    this.head.add(skull, shell, brim, ridge);
    this.group.add(this.head);

    for (let i = 0; i < VERTEBRAE; i++) {
      const size = 1 - (i / VERTEBRAE) * 0.42;
      const disc = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0125 * size, 0.034 * size, 6, 12),
        new THREE.MeshStandardMaterial({ color: "#3a362c", roughness: 0.5 }),
      );
      this.spine.push(disc);
      this.group.add(disc);
    }

    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      }),
    );
    this.group.add(this.glow, this.light);
  }

  /** 0 is a fresh back, 1 is the shift limit. */
  setHeat(ratio: number) {
    this.heat = ratio;
  }

  private tmp = {
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    up: new THREE.Vector3(),
    side: new THREE.Vector3(),
    back: new THREE.Vector3(),
    lastBack: new THREE.Vector3(),
    basis: new THREE.Matrix4(),
    color: new THREE.Color(),
  };

  private orient(mesh: THREE.Object3D, up: THREE.Vector3, side: THREE.Vector3) {
    const forward = this.tmp.b.crossVectors(up, side).normalize();
    const z = this.tmp.a.crossVectors(forward, up).normalize();
    this.tmp.basis.makeBasis(forward, up, z);
    mesh.quaternion.setFromRotationMatrix(this.tmp.basis);
  }

  /** `heading` is which way the feet point, in radians about y. 0 is +x. */
  update(p: Bones, stature: number, seconds: number, heading = 0) {
    const t = this.tmp;
    const k = stature / 1.7;

    for (const { mesh, from, to } of this.bones) {
      t.a.subVectors(p[to], p[from]);
      const length = t.a.length() || 1e-4;
      mesh.position.copy(p[from]);
      mesh.quaternion.setFromUnitVectors(UP, t.a.divideScalar(length));
      mesh.scale.set(k, length, k);
    }
    for (const { mesh, at } of this.balls) {
      mesh.position.copy(p[at]);
      mesh.scale.setScalar(k);
    }
    (["l", "r"] as const).forEach((s, i) => {
      const ankle = p[`ankle_${s}`];
      const toes = 0.058 * k;
      this.feet[i].position.set(
        ankle.x + toes * Math.cos(heading), 0.04 * k, ankle.z - toes * Math.sin(heading),
      );
      this.feet[i].rotation.y = heading;
      this.hands[i].position.copy(p[`hand_${s}`]);
      t.a.subVectors(p[`hand_${s}`], p[`wrist_${s}`]).normalize();
      this.hands[i].quaternion.setFromUnitVectors(UP, t.a);
    });

    // Torso. The pelvis faces where the hips face, the chest where the
    // shoulders face, and the belly sits halfway.
    const hips = new THREE.Vector3().subVectors(p.hip_r, p.hip_l).normalize();
    const shoulders = new THREE.Vector3().subVectors(p.shoulder_r, p.shoulder_l).normalize();
    const trunk = new THREE.Vector3().subVectors(p.neck, p.pelvis);
    const length = trunk.length();
    trunk.normalize();
    const bend = Math.acos(THREE.MathUtils.clamp(trunk.y, -1, 1));

    // A bent back is round, so the spine bows away from the straight line.
    const middle = new THREE.Vector3().addVectors(hips, shoulders).normalize();
    const out = t.back.crossVectors(middle, trunk).normalize();
    const bow = length * (0.02 + 0.13 * Math.sin(Math.min(bend, 1.5)));
    const control = new THREE.Vector3()
      .addVectors(p.pelvis, p.neck)
      .multiplyScalar(0.5)
      .addScaledVector(out, bow * 2);
    const curve = new THREE.QuadraticBezierCurve3(p.pelvis, control, p.neck);

    const place = (mesh: THREE.Mesh, at: number, side: THREE.Vector3, size: Vec3) => {
      curve.getPoint(at, mesh.position);
      curve.getTangent(at, t.up);
      this.orient(mesh, t.up, side);
      mesh.scale.set(size[0] * k, size[1] * k, size[2] * k);
    };
    place(this.pelvis, 0.03, hips, [0.094, 0.098, 0.132]);
    place(this.belly, 0.35, middle, [0.09, 0.15, 0.118]);
    place(this.chest, 0.69, shoulders, [0.106, 0.185, 0.15]);

    t.up.subVectors(p.head, p.neck).normalize();
    this.head.position.copy(p.head).addScaledVector(t.up, 0.012 * k);
    this.orient(this.head, t.up.lerp(UP, 0.25).normalize(), shoulders);
    this.head.scale.setScalar(k);

    // The gauge
    const lit = Math.min(this.heat, 1) * VERTEBRAE;
    const over = this.heat > 1 ? 0.75 + 0.25 * Math.sin(seconds * 7) : 1;
    heatColor(this.heat, t.color);
    this.spine.forEach((disc, i) => {
      const at = 0.05 + (i / (VERTEBRAE - 1)) * 0.86;
      curve.getPoint(at, disc.position);
      curve.getTangent(at, t.up);
      t.side.copy(hips).lerp(shoulders, at).normalize();
      const back = t.lastBack.crossVectors(t.side, t.up).normalize();
      const depth = 0.094 + 0.014 * Math.sin(at * Math.PI);
      disc.position.addScaledVector(back, depth * k);
      this.orient(disc, t.side, t.up);
      disc.scale.setScalar(k);
      const on = THREE.MathUtils.clamp(lit - i, 0, 1);
      disc.material.color.set("#3a362c").lerp(t.color, on);
      disc.material.emissive.copy(t.color);
      disc.material.emissiveIntensity = on * 0.8 * over;
    });

    const strength = THREE.MathUtils.smoothstep(this.heat, 0.05, 1) * over;
    this.glow.position.copy(this.spine[1].position);
    this.glow.material.color.copy(t.color);
    this.glow.material.opacity = strength * 0.62;
    this.glow.scale.setScalar((0.26 + strength * 0.4) * k);
    this.light.position.copy(this.spine[1].position).addScaledVector(out, 0.1);
    this.light.color.copy(t.color);
    this.light.intensity = strength * 0.85;
  }
}

type Vec3 = [number, number, number];
