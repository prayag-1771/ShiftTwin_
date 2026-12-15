/** A small worker drawn on a canvas. Light enough to run a hundred at once. */
import type { Joint, Layout, LiftTask, Worker, WorkerAssessment } from "@/contracts/types";
import { fivePoses, PICK, PLACE, segment, stepAt } from "./cycle";
import type { Pose, Vec } from "./pose";
import { stageView } from "./station";

export type Rgb = [number, number, number];
type P = [number, number];

export const BEFORE: Rgb = [232, 105, 58];
export const AMBER: Rgb = [224, 163, 58];
export const AFTER: Rgb = [61, 174, 150];
const BONE: Rgb = [217, 210, 194];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const css = ([r, g, b]: Rgb) => `rgb(${r | 0} ${g | 0} ${b | 0})`;

export interface Stickman {
  poses: Pose[];
  /** How far the worker steps round to the place point, in radians. */
  round: number;
}

/** Where to draw: the ankles and the floor in pixels, and pixels per metre. */
export interface Spot {
  x: number;
  floor: number;
  scale: number;
}

/** The place point is drawn opposite the pick point, so both can be seen. */
export function stickman(
  task: LiftTask,
  layout: Layout,
  worker: Worker,
  scored?: WorkerAssessment,
): Stickman {
  const view = stageView(task, layout, worker, "before", scored);
  return {
    poses: fivePoses(view.frames).map((f) => f.joints as Pose),
    round: view.bearingDeg === 0 ? 0 : ((180 - layout.turn_deg) * Math.PI) / 180,
  };
}

export function drawStickman(
  g: CanvasRenderingContext2D,
  man: Stickman,
  phase: number,
  spot: Spot,
  /** Colour says how hard the layout is. `detail` goes from 0 in the crowd to 1 up close. */
  { color, alpha = 1, detail = 0 }: { color: Rgb; alpha?: number; detail?: number },
) {
  if (alpha <= 0.01) return;
  const { scale } = spot;
  const { i, u } = segment(phase);
  const [from, to] = [man.poses[i], man.poses[i + 1]];
  const turn = man.round * stepAt(phase);

  const flat = (v: Vec, yaw: number): P => [
    spot.x - (v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw)) * scale,
    spot.floor - v[1] * scale,
  ];
  const joint = (j: Joint): P =>
    flat([lerp(from[j][0], to[j][0], u), lerp(from[j][1], to[j][1], u), lerp(from[j][2], to[j][2], u)], turn);
  const hands = (pose: Pose, yaw: number): P => {
    const a = flat(pose.hand_l, yaw);
    const b = flat(pose.hand_r, yaw);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const line = (points: P[], width: number) => {
    g.lineWidth = Math.max(1, width * scale);
    g.beginPath();
    points.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };

  const pickAt = hands(man.poses[1], 0);
  const placeAt = hands(man.poses[3], man.round);
  const body = css(mix(color, BONE, detail));
  const accent = css(mix(BONE, color, detail));

  g.save();
  g.lineCap = g.lineJoin = "round";
  g.globalAlpha = alpha * 0.5;
  g.strokeStyle = "#837c6c";
  for (const [x, y] of [pickAt, placeAt]) {
    const deck = y + 0.12 * scale;
    line([[x - 0.2 * scale, deck], [x + 0.2 * scale, deck]], 0.03);
    if (spot.floor - deck > 0.06 * scale)
      for (const side of [-0.14, 0.14])
        line([[x + side * scale, deck], [x + side * scale, spot.floor]], 0.016);
  }

  const left: Joint[][] = [["hip_l", "knee_l", "ankle_l"], ["shoulder_l", "elbow_l", "hand_l"]];
  const right: Joint[][] = [["hip_r", "knee_r", "ankle_r"], ["shoulder_r", "elbow_r", "hand_r"]];
  // The left side is nearer to us until the worker has turned round.
  const [near, far] = Math.cos(turn) >= 0 ? [left, right] : [right, left];

  g.strokeStyle = body;
  g.globalAlpha = alpha * 0.45;
  line(far[0].map(joint), 0.08);
  line(far[1].map(joint), 0.055);

  // The box waits, travels with the hands, then is carried off.
  const gone = Math.max(0, (phase - PLACE) / (1 - PLACE));
  const [bx, by] =
    phase < PICK ? pickAt : phase < PLACE ? mid(joint("hand_l"), joint("hand_r")) : placeAt;
  g.globalAlpha = alpha * (1 - gone);
  g.fillStyle = "#c99a5f";
  g.beginPath();
  g.roundRect(bx - 0.13 * scale, by - 0.11 * scale, 0.26 * scale, 0.22 * scale, 0.015 * scale);
  g.fill();
  if (detail > 0.3) {
    g.fillStyle = "#e6d3ac";
    g.fillRect(bx - 0.022 * scale, by - 0.11 * scale, 0.044 * scale, 0.22 * scale);
  }

  g.globalAlpha = alpha;
  line(near[0].map(joint), 0.085);
  const [ax, ay] = joint(near[0][2]);
  const toe = Math.cos(turn) * 0.14 * scale;
  line([[ax, ay + 0.035 * scale], [ax - toe, ay + 0.035 * scale]], 0.05);

  // The back bows away from the box as the worker bends.
  const pelvis = joint("pelvis");
  const neck = joint("neck");
  const lean = Math.atan2(pelvis[0] - neck[0], pelvis[1] - neck[1]);
  const bow = (0.02 + 0.13 * Math.min(1, Math.abs(lean))) * scale * (lean < 0 ? -1 : 1);
  const back: P = [
    (pelvis[0] + neck[0]) / 2 + bow * Math.cos(lean),
    (pelvis[1] + neck[1]) / 2 - bow * Math.sin(lean),
  ];
  const trunk = (width: number, shift = 0) => {
    const [sx, sy] = [shift * Math.cos(lean) * scale, -shift * Math.sin(lean) * scale];
    g.lineWidth = Math.max(1.5, width * scale);
    g.beginPath();
    g.moveTo(pelvis[0] + sx, pelvis[1] + sy);
    g.quadraticCurveTo(back[0] + sx, back[1] + sy, neck[0] + sx, neck[1] + sy);
    g.stroke();
  };
  trunk(0.16);
  const head = joint("head");
  line([neck, head], 0.065);

  if (detail > 0.3) {
    g.strokeStyle = accent;
    g.setLineDash([0.1, 0.05 * scale]);
    trunk(0.032, lean < 0 ? -0.05 : 0.05);
    g.setLineDash([]);
  }

  const tilt = Math.atan2(head[0] - neck[0], neck[1] - head[1]);
  const ahead = Math.cos(turn) >= 0 ? -1 : 1;
  g.save();
  g.translate(head[0], head[1]);
  g.rotate(tilt);
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, 0, 0.085 * scale, 0.1 * scale, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = accent;
  g.beginPath();
  g.ellipse(0, -0.02 * scale, 0.1 * scale, 0.105 * scale, 0, Math.PI, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.roundRect((ahead < 0 ? -0.14 : -0.1) * scale, -0.04 * scale, 0.24 * scale, 0.028 * scale, 0.012 * scale);
  g.fill();
  g.restore();

  g.strokeStyle = detail > 0.5 ? "#f2ecdf" : body;
  line(near[1].map(joint), 0.06);
  g.restore();
}

const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
