/**
 * The same people, doing the same job at a better layout. Nobody has been filmed
 * doing that, so each pick and place is worked out, and the rest of the clip
 * stays as it was.
 */
import * as THREE from "three";
import type { Joint, Layout, Movement } from "@/contracts/types";
import { JOINTS } from "./clip";
import { smooth, stepAt } from "./cycle";
import type { Bones } from "./figure";
import { blend, makeBones, PICK, PLACE, poseAt, toPoses } from "./motion";
import { sketchFrames } from "./pose";

const UP = new THREE.Vector3(0, 1, 0);
const REACH_SECONDS = 1.1; // to bend to a pick, and to straighten up after a place
const ROOM = 0.5; // metres between two surfaces, or one is in the way of the other
const STEP_ROUND = THREE.MathUtils.degToRad(80); // how far to turn to get that room
const OVERHEAD_CM = 130; // a shelf this high is clear of someone bending under it
const JOIN = 0.45; // the share of that spent changing from the clip's movement to ours

export const middleOf = (b: Bones, out = new THREE.Vector3()) =>
  out.addVectors(b.hand_l, b.hand_r).multiplyScalar(0.5);
export const feetOf = (b: Bones, out = new THREE.Vector3()) =>
  out.addVectors(b.ankle_l, b.ankle_r).multiplyScalar(0.5).setY(0);

/** An angle brought to between -180 and 180 degrees. */
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Where someone stands to reach a surface, and which way it is from there. */
export interface Stance {
  feet: THREE.Vector3;
  /** Turns +x towards the surface. */
  yaw: number;
}

export function stanceAt(b: Bones): Stance {
  const feet = feetOf(b);
  const ahead = middleOf(b).sub(feet);
  // Hands right above the feet don't point anywhere, so use the hips instead.
  if (Math.hypot(ahead.x, ahead.z) < 0.12)
    ahead.subVectors(b.hip_r, b.hip_l).applyAxisAngle(UP, Math.PI / 2);
  return { feet, yaw: Math.atan2(-ahead.z, ahead.x) };
}

const ahead = (yaw: number, distance: number) =>
  new THREE.Vector3(distance, 0, 0).applyAxisAngle(UP, yaw);

export const nearest = (seconds: number[], at: number) =>
  seconds.reduce((best, s, i) => (Math.abs(s - at) < Math.abs(seconds[best] - at) ? i : best), 0);

const other = (j: Joint) =>
  (j.endsWith("_l") ? `${j.slice(0, -1)}r` : j.endsWith("_r") ? `${j.slice(0, -1)}l` : j) as Joint;

/** The same pose in a mirror, for turning left instead of right. */
function mirrored(b: Bones): Bones {
  const out = makeBones();
  for (const j of JOINTS) out[j].copy(b[other(j)]).setZ(-b[other(j)].z);
  return out;
}

/** `seen` is how they moved in the clip, at each of the movement's `seconds`. */
export function planned(seen: Bones[], { seconds, carries, stature_cm }: Movement, layout: Layout): Bones[] {
  const out = seen.map((b) => {
    const copy = makeBones();
    for (const j of JOINTS) copy[j].copy(b[j]);
    return copy;
  });
  const worker = { label: "", mass_kg: 70, stature_cm };
  const pose = makeBones();
  const stances = carries.map(({ pick, place }) => {
    const [from, to] = [pick, place].map((at) => stanceAt(seen[nearest(seconds, at)]));
    return { from, to, round: wrap(to.yaw - from.yaw) };
  });
  // Everything comes closer, so two surfaces on the same side could end up in the
  // same spot. Then the second one goes further round, the way they already turn.
  const side = Math.sign(stances.reduce((sum, { round }) => sum + round, 0)) || -1;
  const [near, far] = [layout.pick_distance_cm / 100, layout.place_distance_cm / 100];
  const overhead = Math.max(layout.pick_height_cm, layout.place_height_cm) >= OVERHEAD_CM;
  for (const stance of stances) {
    const gap = stance.to.feet
      .clone()
      .sub(stance.from.feet)
      .add(ahead(stance.from.yaw + stance.round, far))
      .sub(ahead(stance.from.yaw, near));
    if (gap.length() < ROOM && !overhead)
      stance.round = side * Math.max(STEP_ROUND, Math.abs(stance.round));
  }

  carries.forEach(({ pick, place }, n) => {
    const { from, to, round } = stances[n];
    const twist = Math.min(THREE.MathUtils.degToRad(layout.turn_deg), Math.abs(round));
    const left = round > 0;
    const frames = sketchFrames({ ...layout, turn_deg: THREE.MathUtils.radToDeg(twist) }, worker);
    const poses = left ? toPoses(frames).map(mirrored) : toPoses(frames);
    const step = wrap(round - (left ? twist : -twist)); // the feet turn the rest of the way

    const before = n ? pick - carries[n - 1].place : Infinity;
    const after = n < carries.length - 1 ? carries[n + 1].pick - place : Infinity;
    const lead = Math.min(REACH_SECONDS, before / 2);
    const tail = Math.min(REACH_SECONDS, after / 2);

    seconds.forEach((at, i) => {
      if (at <= pick - lead || at >= place + tail) return;
      const phase =
        at < pick
          ? PICK * (1 - (pick - at) / lead)
          : at < place
            ? PICK + ((at - pick) / (place - pick)) * (PLACE - PICK)
            : PLACE + ((at - place) / tail) * (1 - PLACE);
      const turned = at < place ? stepAt(phase) : 1;
      poseAt(pose, poses, phase);
      const stride = Math.sin(turned * Math.PI) * Math.min(1, Math.abs(step) / 0.6) * 0.05;
      pose.ankle_l.y += Math.max(0, Math.sin(turned * Math.PI * 2)) * stride;
      pose.ankle_r.y += Math.max(0, -Math.sin(turned * Math.PI * 2)) * stride;
      for (const j of JOINTS) {
        pose[j].applyAxisAngle(UP, from.yaw + step * turned);
        pose[j].x += THREE.MathUtils.lerp(from.feet.x, to.feet.x, turned);
        pose[j].z += THREE.MathUtils.lerp(from.feet.z, to.feet.z, turned);
      }
      const joined = Math.min(1, (at - pick + lead) / (lead * JOIN), (place + tail - at) / (tail * JOIN));
      blend(out[i], seen[i], pose, smooth(joined));
    });
  });
  return out;
}
