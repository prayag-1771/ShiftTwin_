/** What we keep of a clip: how everyone's joints moved, and never the footage. */
import type { Clip, Joint, Movement, PeopleMeasurement } from "@/contracts/types";

/** The order that a Movement lists its joints in. */
export const JOINTS: Joint[] = [
  "head", "neck", "pelvis", "l5s1",
  "shoulder_l", "shoulder_r", "elbow_l", "elbow_r", "wrist_l", "wrist_r", "hand_l", "hand_r",
  "hip_l", "hip_r", "knee_l", "knee_r", "ankle_l", "ankle_r",
];
const [LEFT, RIGHT] = [JOINTS.indexOf("ankle_l") * 3, JOINTS.indexOf("ankle_r") * 3];

/** The same movement by someone taller or shorter, standing in the same place. */
function atHeight(movement: Movement, height: number): Movement {
  const grow = height / movement.stature_cm;
  if (grow === 1) return movement;
  return {
    ...movement,
    stature_cm: height,
    points: movement.points.map((row) => {
      const feet = [0, 1, 2].map((axis) => (axis === 1 ? 0 : (row[LEFT + axis] + row[RIGHT + axis]) / 2));
      return row.map((v, i) => Math.round(feet[i % 3] + (v - feet[i % 3]) * grow));
    }),
  };
}

/** Null when the server couldn't place people in a room. */
export function clipOf(
  { people }: PeopleMeasurement,
  heights: Record<string, number>,
  liftBy: string,
): Clip | null {
  const moved = people.flatMap((p) => (p.movement ? [atHeight(p.movement, heights[p.label])] : []));
  return moved.length ? { people: moved as Clip["people"], lift_by: liftBy } : null;
}
