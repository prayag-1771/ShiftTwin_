import type {
  Assessment,
  Layout,
  LayoutLimits,
  LiftTask,
  OptimiseResult,
  PersonLift,
  Station,
  Worker,
  WorkerAssessment,
} from "@/contracts/types";
import replay from "@/contracts/shift_replay.json";
import { reach, sketchFrames } from "./pose";
import type { StageView, Surface } from "./scene";

export type Field = keyof Layout;
export const FIELDS: Field[] = [
  "pick_height_cm",
  "pick_distance_cm",
  "place_height_cm",
  "place_distance_cm",
  "turn_deg",
];

export const FIELD_TEXT: Record<Field, { label: string; unit: string; help: string }> = {
  pick_height_cm: { label: "Pick height", unit: "cm", help: "Floor to the hands" },
  pick_distance_cm: { label: "Pick reach", unit: "cm", help: "Ankles to the hands" },
  place_height_cm: { label: "Place height", unit: "cm", help: "Floor to the hands" },
  place_distance_cm: { label: "Place reach", unit: "cm", help: "Ankles to the hands" },
  turn_deg: { label: "Body twist", unit: "°", help: "Shoulders turned away from the hips" },
};

export const withUnit = (field: Field, value: number) =>
  `${Math.round(value)}${FIELD_TEXT[field].unit === "°" ? "°" : " cm"}`;

/** What to do on the floor, in the words someone would use there. */
export function changeText(field: Field, before: number, after: number): string {
  const up = after > before;
  switch (field) {
    case "pick_height_cm":
      return up ? "Raise the pick point" : "Lower the pick point";
    case "pick_distance_cm":
      return up ? "Move the pick point back" : "Bring the pick point closer";
    case "place_height_cm":
      return up ? "Raise the place point" : "Lower the place point";
    case "place_distance_cm":
      return up ? "Place further away" : "Let the worker step in to place";
    case "turn_deg":
      return up ? "Allow more twist" : "Step round instead of twisting";
  }
}

/** Damage at which the lifting tool gives even odds that a job is high-risk. */
export const LIMIT_DAMAGE = replay.limit_damage;

/**
 * Daily back load as a share of the shift limit: 1 is the limit. Every lift in
 * a shift adds the same damage, so part of a shift is a straight share of it.
 */
export const loadShare = (damage: number, partOfShift = 1) => (damage * partOfShift) / LIMIT_DAMAGE;

/** Hours into the shift when the limit is reached, or null if it never is. */
export function crossesAt(damage: number, shiftHours: number): number | null {
  const full = loadShare(damage);
  return full > 1 ? shiftHours / full : null;
}

export const worst = (a: Assessment): WorkerAssessment =>
  a.workers.find((w) => w.worker.label === a.worst_worker) ?? a.workers[0];

/** What is still over a limit, in words. Better is not the same as safe. */
export function stillHigh(a: Assessment): string[] {
  const load = loadShare(worst(a).shift.damage);
  const index = a.niosh.lifting_index;
  const posture = Math.max(...a.workers.map((w) => w.reba.score));
  return [
    index == null && "the lift is outside what the NIOSH equation covers",
    index != null && index > 1 && `the lifting index is ${index.toFixed(2)}, above 1.0`,
    load > 1 && `the back load is ${Math.round(load * 100)}% of the shift limit`,
    posture >= 8 && `the posture score is ${posture}, which is high risk`,
  ].filter((text) => text !== false);
}

export const workerIn = (a: Assessment, label: string): WorkerAssessment =>
  a.workers.find((w) => w.worker.label === label) ?? worst(a);

export const totalLifts = (task: LiftTask) => Math.round(task.lifts_per_hour * task.shift_hours);

export const sameLayout = (a: Layout, b: Layout) =>
  FIELDS.every((f) => Math.abs(a[f] - b[f]) < 0.5);

/** One person's lift at a station. A clip can show several people lifting. */
export interface Lift {
  /** Who it is in the clip. Empty when the station was measured by hand. */
  label: string;
  task: LiftTask;
  limits?: LayoutLimits;
  result?: OptimiseResult | null;
}

/** Everyone who lifts here, in the order the clip numbers them. */
export const liftsOf = (station: Station): Lift[] =>
  [
    { label: station.clip?.lift_by ?? "", task: station.task, limits: station.limits, result: station.result },
    ...(station.others ?? []),
  ].sort((a, b) => a.label.localeCompare(b.label));

const isMain = (station: Station, label: string) => !station.others?.some((o) => o.label === label);

/** The station as it is for one person, so that every panel can show anyone's lift. */
export const stationFor = (station: Station, { task, limits, result }: Lift): Station => ({
  ...station,
  task,
  limits,
  result,
});

/** Puts one person's lift back into the station that everyone shares. */
export function withLift(station: Station, { label, task, limits, result }: Lift): Station {
  if (isMain(station, label)) return { ...station, task, limits, result };
  const others = station.others!.map((o) => (o.label === label ? { label, task, limits, result } : o));
  return { ...station, others: others as [PersonLift] };
}

/** Who to ask the API about. The station's own lift has no name there. */
export const whoToAsk = (station: Station, label: string) => (isMain(station, label) ? undefined : label);

/** True when the result was worked out for this station and not borrowed. */
export const resultFits = (station: Pick<Station, "task" | "result">) =>
  !!station.result && sameLayout(station.result.before.layout, station.task.layout);

/** A conveyor can't be moved much, so whichever end is at working height gets
    it. Only the layout decides this: locking a number must not redraw the room. */
function surfaces({ layout }: LiftTask): { pick: Surface; place: Surface } {
  const { pick_height_cm: pick, place_height_cm: place } = layout;
  const shelf = (height: number) => height >= 130;
  const unloading = pick >= 60 && place < 60;
  return {
    pick: shelf(pick) ? "shelf" : unloading ? "conveyor" : "lift",
    place: shelf(place) ? "shelf" : unloading || place < 45 ? "lift" : "conveyor",
  };
}

/** A lift with no twist to somewhere well above or below stays straight ahead. */
function bearing({ layout }: LiftTask): number {
  const straight =
    layout.turn_deg < 20 && Math.abs(layout.pick_height_cm - layout.place_height_cm) >= 40;
  return straight ? 0 : Math.max(90, layout.turn_deg);
}

/** Everything the 3D stage needs. The station decides what it looks like, and
    `layout` can be any other arrangement of it. */
export function stageView(
  task: LiftTask,
  layout: Layout,
  worker: Worker,
  tone: "before" | "after",
  scored?: WorkerAssessment,
): StageView {
  return {
    frames: scored?.keyframes ?? sketchFrames(layout, worker),
    layout,
    statureCm: worker.stature_cm,
    bearingDeg: bearing(task),
    ...surfaces(task),
    tone,
  };
}

export type End = "pick" | "place";

/** Height and reach of the hands at one end of the lift. */
export const handsAt = (layout: Layout, end: End) =>
  end === "pick"
    ? { height: layout.pick_height_cm, distance: layout.pick_distance_cm }
    : { height: layout.place_height_cm, distance: layout.place_distance_cm };

/** The end of the lift that needs fixing most, which is the one worth drawing. */
export function harderEnd(layout: Layout, scored?: Assessment): End {
  if (scored) {
    const { origin, destination } = scored.niosh;
    return origin.rwl_kg <= destination.rwl_kg ? "pick" : "place";
  }
  // Not scored yet: further from knuckle height and further away is harder.
  const strain = (end: End) => {
    const { height, distance } = handsAt(layout, end);
    return Math.abs(height - 75) + distance;
  };
  return strain("pick") >= strain("place") ? "pick" : "place";
}

export const poseAtEnd = (layout: Layout, statureCm: number, end: End = "pick") => {
  const { height, distance } = handsAt(layout, end);
  return reach(statureCm, distance, height);
};
