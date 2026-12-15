/**
 * Turns the engine's keyframes into smooth movement. Joints are blended in
 * between, then arms and legs are put back to their true length so that nobody
 * shrinks halfway through a lift.
 */
import * as THREE from "three";
import type { Joint, Keyframe } from "@/contracts/types";
import { JOINTS } from "./clip";
import { fivePoses, segment } from "./cycle";
import type { Bones } from "./figure";

export { PICK, PLACE, stepAt } from "./cycle";

const UPPER: Joint[] = [
  "head", "shoulder_l", "shoulder_r", "elbow_l", "elbow_r", "wrist_l", "wrist_r", "hand_l", "hand_r",
];

export const makeBones = (): Bones =>
  Object.fromEntries(JOINTS.map((j) => [j, new THREE.Vector3()])) as Bones;

const toBones = (frame: Keyframe): Bones =>
  Object.fromEntries(
    JOINTS.map((j) => [j, new THREE.Vector3(...(frame.joints[j] as [number, number, number]))]),
  ) as Bones;

export const toPoses = (frames: Keyframe[]): Bones[] => fivePoses(frames).map(toBones);

export interface Lengths {
  thigh: number;
  shank: number;
  upper: number;
  lower: number;
  forearmShare: number;
  trunk: number;
}

export function measure(p: Bones): Lengths {
  const forearm = p.elbow_l.distanceTo(p.wrist_l);
  const lower = p.elbow_l.distanceTo(p.hand_l);
  return {
    thigh: p.hip_l.distanceTo(p.knee_l),
    shank: p.knee_l.distanceTo(p.ankle_l),
    upper: p.shoulder_l.distanceTo(p.elbow_l),
    lower,
    forearmShare: forearm / lower,
    trunk: p.pelvis.distanceTo(p.neck),
  };
}

const dir = new THREE.Vector3();
const pole = new THREE.Vector3();

/** Places the middle joint of a two-bone limb, bending towards where it already is. */
function bend(root: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3, a: number, b: number) {
  dir.subVectors(end, root);
  const gap = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 1e-3, (a + b) * 0.998);
  dir.normalize();
  end.copy(root).addScaledVector(dir, gap);
  pole.subVectors(mid, root);
  pole.addScaledVector(dir, -pole.dot(dir));
  if (pole.lengthSq() < 1e-8) pole.set(0.001, 0, 0);
  pole.normalize();
  const along = (a * a - b * b + gap * gap) / (2 * gap);
  mid
    .copy(root)
    .addScaledVector(dir, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
}

const shift = new THREE.Vector3();
const foot = new THREE.Vector3();

export function blend(out: Bones, a: Bones, b: Bones, t: number): Bones {
  for (const j of JOINTS) out[j].lerpVectors(a[j], b[j], t);

  const la = measure(a);
  const lb = measure(b);
  return settle(out, (key) => THREE.MathUtils.lerp(la[key], lb[key], t));
}

/** Puts every limb back to its true length, with the feet and hips where they are. */
export function settle(out: Bones, size: (key: keyof Lengths) => number): Bones {
  // Trunk first. The shoulders, arms and head travel with the neck.
  shift.subVectors(out.neck, out.pelvis).setLength(size("trunk")).add(out.pelvis).sub(out.neck);
  out.neck.add(shift);
  for (const j of UPPER) if (!j.startsWith("hand")) out[j].add(shift);

  for (const s of ["l", "r"] as const) {
    foot.copy(out[`ankle_${s}`]);
    bend(out[`hip_${s}`], out[`knee_${s}`], foot, size("thigh"), size("shank"));
    bend(out[`shoulder_${s}`], out[`elbow_${s}`], out[`hand_${s}`], size("upper"), size("lower"));
    out[`wrist_${s}`].lerpVectors(out[`elbow_${s}`], out[`hand_${s}`], size("forearmShare"));
  }
  return out;
}

export function poseAt(out: Bones, poses: Bones[], phase: number): Bones {
  const { i, u } = segment(phase);
  return blend(out, poses[i], poses[i + 1], u);
}
