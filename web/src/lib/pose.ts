/**
 * Draws a believable person reaching a point. For pictures only: scores come
 * from the engine, and so do the postures of any layout it has scored.
 */
import type { Joint, Keyframe, Layout, Worker } from "@/contracts/types";

export type Vec = [number, number, number];
export type Pose = Record<Joint, Vec>;

// Body segments as a share of standing height (Drillis and Contini, 1966)
const ANKLE = 0.039;
const SHANK = 0.246;
const THIGH = 0.245;
const TRUNK = 0.288;
const UPPER_ARM = 0.186;
const FOREARM = 0.146;
const HAND = 0.054;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Side {
  trunk: number;
  hip: [number, number];
  shoulder: [number, number];
  knee: [number, number];
}

/** Tries every trunk and knee bend and keeps the least awkward that reaches. */
function settle(m: number, x: number, y: number): Side {
  let best: Side | null = null;
  let bestCost = Infinity;
  const arm = (UPPER_ARM + FOREARM + HAND) * m;

  for (let trunkDeg = 0; trunkDeg <= 93; trunkDeg += 3) {
    const trunk = rad(trunkDeg);
    for (let kneeDeg = 0; kneeDeg <= 110; kneeDeg += 5) {
      const shank = rad(kneeDeg) * 0.38;
      const thigh = rad(kneeDeg) - shank;
      const knee: [number, number] = [
        SHANK * m * Math.sin(shank),
        ANKLE * m + SHANK * m * Math.cos(shank),
      ];
      // The hips move back as the trunk bends, which keeps a person balanced.
      const hip: [number, number] = [
        knee[0] - THIGH * m * Math.sin(thigh) - 0.1 * m * Math.sin(trunk),
        knee[1] + THIGH * m * Math.cos(thigh),
      ];
      const shoulder: [number, number] = [
        hip[0] + TRUNK * m * Math.sin(trunk),
        hip[1] + TRUNK * m * Math.cos(trunk),
      ];
      const dx = x - shoulder[0];
      const dy = y - shoulder[1];
      const gap = Math.hypot(dx, dy);
      const miss = Math.max(0, gap - arm * 0.985) + Math.max(0, 0.16 - gap);
      const raise = Math.abs((Math.atan2(dx, -dy) * 180) / Math.PI);
      const centre = (0.55 * (hip[0] + shoulder[0])) / 2 + (0.1 * (hip[0] + knee[0])) / 2;
      const cost =
        (trunkDeg / 60) ** 2 * 0.9 +
        (kneeDeg / 90) ** 2 * 1.25 +
        (raise / 80) ** 2 * 0.7 +
        miss * 400 +
        Math.max(0, Math.abs(centre - 0.04) - 0.1) * 12;
      if (cost < bestCost) {
        bestCost = cost;
        best = { trunk, hip, shoulder, knee };
      }
    }
  }
  return best!;
}

/** Distances in centimetres, joints in metres. */
export function reach(statureCm: number, distanceCm: number, heightCm: number, turnDeg = 0): Pose {
  const m = statureCm / 100;
  const x = distanceCm / 100;
  const y = heightCm / 100;
  const { trunk, hip, shoulder, knee } = settle(m, x, y);

  const upper = UPPER_ARM * m;
  const lower = (FOREARM + HAND) * m;
  const dx = x - shoulder[0];
  const dy = y - shoulder[1];
  const gap = clamp(Math.hypot(dx, dy), 0.16, (upper + lower) * 0.985);
  const aim = Math.atan2(dy, dx);
  const bend = Math.acos(clamp((upper ** 2 + gap ** 2 - lower ** 2) / (2 * upper * gap), -1, 1));
  const elbow = [
    shoulder[0] + upper * Math.cos(aim - bend),
    shoulder[1] + upper * Math.sin(aim - bend),
  ];
  const hand = [shoulder[0] + gap * Math.cos(aim), shoulder[1] + gap * Math.sin(aim)];
  const share = FOREARM / (FOREARM + HAND);
  const wrist = [elbow[0] + (hand[0] - elbow[0]) * share, elbow[1] + (hand[1] - elbow[1]) * share];

  const cos = Math.cos(rad(turnDeg));
  const sin = Math.sin(rad(turnDeg));
  const still = (px: number, py: number, pz: number): Vec => [px, py, pz];
  const turned = (px: number, py: number, pz: number): Vec => {
    const q = px - hip[0];
    return [hip[0] + q * cos - pz * sin, py, q * sin + pz * cos];
  };

  const neck = [
    shoulder[0] + 0.052 * m * Math.sin(trunk * 0.8),
    shoulder[1] + 0.052 * m * Math.cos(trunk * 0.8),
  ];
  const tilt = trunk * 0.7 + 0.12;
  const shoulderHalf = 0.112 * m;
  const hipHalf = 0.06 * m;

  return {
    head: turned(neck[0] + 0.115 * m * Math.sin(tilt), neck[1] + 0.115 * m * Math.cos(tilt), 0),
    neck: turned(neck[0], neck[1], 0),
    pelvis: still(hip[0], hip[1], 0),
    l5s1: still(hip[0] + 0.05 * m * Math.sin(trunk), hip[1] + 0.05 * m * Math.cos(trunk), 0),
    shoulder_l: turned(shoulder[0], shoulder[1], -shoulderHalf),
    shoulder_r: turned(shoulder[0], shoulder[1], shoulderHalf),
    elbow_l: turned(elbow[0], elbow[1], -shoulderHalf - 0.015),
    elbow_r: turned(elbow[0], elbow[1], shoulderHalf + 0.015),
    wrist_l: turned(wrist[0], wrist[1], -0.15),
    wrist_r: turned(wrist[0], wrist[1], 0.15),
    hand_l: turned(hand[0], hand[1], -0.15),
    hand_r: turned(hand[0], hand[1], 0.15),
    hip_l: still(hip[0], hip[1], -hipHalf),
    hip_r: still(hip[0], hip[1], hipHalf),
    knee_l: still(knee[0], knee[1], -hipHalf - 0.02),
    knee_r: still(knee[0], knee[1], hipHalf + 0.02),
    ankle_l: still(0, ANKLE * m, -hipHalf - 0.04),
    ankle_r: still(0, ANKLE * m, hipHalf + 0.04),
  };
}

/** One lift cycle for a layout the engine has not scored yet. */
export function sketchFrames(layout: Layout, worker: Worker): Keyframe[] {
  const s = worker.stature_cm;
  const stand = reach(s, 20, s * 0.45);
  const frame = (phase: Keyframe["phase"], at: number, holding: boolean, joints: Pose) =>
    ({ phase, at, holding, joints }) as Keyframe;
  return [
    frame("stand", 0, false, stand),
    frame("pick", 0.3, true, reach(s, layout.pick_distance_cm, layout.pick_height_cm)),
    frame("lift", 0.5, true, reach(s, 28, s * 0.56)),
    frame(
      "place",
      0.75,
      true,
      reach(s, layout.place_distance_cm, layout.place_height_cm, layout.turn_deg),
    ),
    frame("stand", 1, false, stand),
  ];
}
