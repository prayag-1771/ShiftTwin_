/* Generated from contracts/schema.json by `npm run contracts`. Do not edit. */

/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Language".
 */
export type Language = "en" | "hi";
export type Grip = "good" | "fair" | "poor";
export type Language1 = "en" | "hi";
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Grip".
 */
export type Grip1 = "good" | "fair" | "poor";
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Joint".
 */
export type Joint =
  | "head"
  | "neck"
  | "pelvis"
  | "l5s1"
  | "shoulder_l"
  | "shoulder_r"
  | "elbow_l"
  | "elbow_r"
  | "wrist_l"
  | "wrist_r"
  | "hand_l"
  | "hand_r"
  | "hip_l"
  | "hip_r"
  | "knee_l"
  | "knee_r"
  | "ankle_l"
  | "ankle_r";
export type Grip2 = "good" | "fair" | "poor";

export interface ShiftTwin {
  [k: string]: unknown;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Advice".
 */
export interface Advice {
  headline: string;
  /**
   * @minItems 1
   */
  steps: [string, ...string[]];
  why: string;
  caveats: string[];
  language: Language;
  written_by: "sample" | "rules" | "model";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "AdviceRequest".
 */
export interface AdviceRequest {
  task: LiftTask;
  result: OptimiseResult;
  language?: Language1;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "LiftTask".
 */
export interface LiftTask {
  name: string;
  load_kg: number;
  lifts_per_hour: number;
  shift_hours: number;
  grip?: Grip;
  layout: Layout;
}
/**
 * The five numbers that describe a lifting station. The optimiser may
 * change these and nothing else.
 *
 * turn_deg is how far the trunk twists away from the hips while placing. It is
 * not the angle between the two surfaces: a worker who steps round to face the
 * place point has almost none.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Layout".
 */
export interface Layout {
  pick_height_cm: number;
  pick_distance_cm: number;
  place_height_cm: number;
  place_distance_cm: number;
  turn_deg: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "OptimiseResult".
 */
export interface OptimiseResult {
  before: Assessment;
  after: Assessment;
  changes: LayoutChange[];
  candidates: Candidate[];
  layouts_tested: number;
  damage_cut_pct: number;
  seconds: number;
  source: "sample" | "engine";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Assessment".
 */
export interface Assessment {
  layout: Layout;
  niosh: Niosh;
  /**
   * @minItems 1
   */
  workers: [WorkerAssessment, ...WorkerAssessment[]];
  /**
   * Label of the worker with the most damage
   */
  worst_worker: string;
  source: "sample" | "engine";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Niosh".
 */
export interface Niosh {
  origin: NioshPoint;
  destination: NioshPoint;
  /**
   * Load over the lower of the two weight limits. None when the lift is outside what the equation covers, which is never a pass.
   */
  lifting_index: number | null;
}
/**
 * The revised NIOSH lifting equation at one end of the lift.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "NioshPoint".
 */
export interface NioshPoint {
  hm: number;
  vm: number;
  dm: number;
  am: number;
  fm: number;
  cm: number;
  rwl_kg: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "WorkerAssessment".
 */
export interface WorkerAssessment {
  worker: Worker;
  reba: Reba;
  shift: ShiftLoad;
  /**
   * @minItems 2
   */
  keyframes: [Keyframe, Keyframe, ...Keyframe[]];
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Worker".
 */
export interface Worker {
  label: string;
  stature_cm: number;
  mass_kg: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Reba".
 */
export interface Reba {
  score: number;
  level: "negligible" | "low" | "medium" | "high" | "very high";
  neck: number;
  trunk: number;
  legs: number;
  upper_arm: number;
  lower_arm: number;
  wrist: number;
}
/**
 * LiFFT over a whole shift.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "ShiftLoad".
 */
export interface ShiftLoad {
  /**
   * Peak load moment about L5/S1
   */
  moment_nm: number;
  lifts: number;
  /**
   * Cumulative damage, the daily dose
   */
  damage: number;
  /**
   * Probability that the job would be classed as high-risk. It is not the probability that a worker gets hurt.
   */
  risk: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Keyframe".
 */
export interface Keyframe {
  phase: "stand" | "pick" | "lift" | "place";
  /**
   * Position in one lift cycle, 0 to 1
   */
  at: number;
  holding: boolean;
  joints: {
    /**
     * @minItems 3
     * @maxItems 3
     */
    [k: string]: [unknown, unknown, unknown];
  };
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "LayoutChange".
 */
export interface LayoutChange {
  field: "pick_height_cm" | "pick_distance_cm" | "place_height_cm" | "place_distance_cm" | "turn_deg";
  before: number;
  after: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Candidate".
 */
export interface Candidate {
  layout: Layout;
  lifting_index: number | null;
  /**
   * For the worst-off worker
   */
  damage: number;
  /**
   * How much of the station has to move. 0 changes nothing.
   */
  effort: number;
  /**
   * True when no other layout is both safer and less effort
   */
  on_front: boolean;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "AssessRequest".
 */
export interface AssessRequest {
  task: LiftTask;
  /**
   * @minItems 1
   */
  population: [Worker, ...Worker[]];
}
/**
 * A load in someone's hands, between two moments in a clip.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Carry".
 */
export interface Carry {
  pick: number;
  place: number;
}
/**
 * What we keep of a CCTV clip: how the joints moved, and never the footage.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Clip".
 */
export interface Clip {
  /**
   * @minItems 1
   * @maxItems 3
   */
  people: [Movement] | [Movement, Movement] | [Movement, Movement, Movement];
  /**
   * Label of the person whose lift the station's own `task` is
   */
  lift_by: string;
}
/**
 * How one person moved, to replay a clip in 3D. Everyone from one clip shares
 * one room: x to the right of the picture, y up from the floor, z towards the
 * camera, all in whole centimetres.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Movement".
 */
export interface Movement {
  label: string;
  stature_cm: number;
  seconds: number[];
  /**
   * For each moment, x, y, z of every joint in the order of `Joint`
   */
  points: number[][];
  carries: Carry[];
}
/**
 * What the site allows. A missing field means the engine's default range.
 * To fix a value in place, set min equal to max.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "LayoutLimits".
 */
export interface LayoutLimits {
  pick_height_cm?: Range | null;
  pick_distance_cm?: Range | null;
  place_height_cm?: Range | null;
  place_distance_cm?: Range | null;
  turn_deg?: Range | null;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Range".
 */
export interface Range {
  min: number;
  max: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "LimitsRequest".
 */
export interface LimitsRequest {
  text: string;
  task: LiftTask;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Measured".
 */
export interface Measured {
  value: number;
  confidence: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "OptimiseRequest".
 */
export interface OptimiseRequest {
  task: LiftTask;
  /**
   * @minItems 1
   */
  population: [Worker, ...Worker[]];
  limits?: LayoutLimits1;
  trials?: number;
  seed?: number;
}
/**
 * What the site allows. A missing field means the engine's default range.
 * To fix a value in place, set min equal to max.
 */
export interface LayoutLimits1 {
  pick_height_cm?: Range | null;
  pick_distance_cm?: Range | null;
  place_height_cm?: Range | null;
  place_distance_cm?: Range | null;
  turn_deg?: Range | null;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "ParsedLimits".
 */
export interface ParsedLimits {
  limits: LayoutLimits;
  understood: Understood[];
  not_understood: string[];
  written_by: "sample" | "rules" | "model";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Understood".
 */
export interface Understood {
  phrase: string;
  effect: string;
}
/**
 * Everyone we could follow in one clip. Nobody is identified.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PeopleMeasurement".
 */
export interface PeopleMeasurement {
  /**
   * @minItems 1
   * @maxItems 3
   */
  people: [PersonSeen] | [PersonSeen, PersonSeen] | [PersonSeen, PersonSeen, PersonSeen];
  /**
   * About the whole clip, not one person
   */
  warnings: string[];
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PersonSeen".
 */
export interface PersonSeen {
  /**
   * Worker 1, 2, 3 from left to right. Never a name and never a ranking.
   */
  label: string;
  /**
   * The height that their distances were scaled to
   */
  stature_cm: number;
  /**
   * Two a second is plenty
   */
  boxes: PersonBox[];
  measurement: VideoMeasurement;
  movement?: Movement | null;
}
/**
 * Where someone is in the picture, as fractions of its width and height, so
 * the website can mark them on the user's own copy of the clip.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PersonBox".
 */
export interface PersonBox {
  seconds: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * What one CCTV clip says about a task. Load, rate and shift length are
 * not here: a camera cannot weigh a box, and a short clip does not show a
 * normal hour. The user types those in.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "VideoMeasurement".
 */
export interface VideoMeasurement {
  pick_height_cm: Measured;
  pick_distance_cm: Measured;
  place_height_cm: Measured;
  place_distance_cm: Measured;
  turn_deg: Measured;
  lifts_seen: number;
  fps: number;
  frames: PoseFrame[];
  warnings: string[];
  source: "sample" | "video";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PoseFrame".
 */
export interface PoseFrame {
  seconds: number;
  joints: {
    /**
     * @minItems 3
     * @maxItems 3
     */
    [k: string]: [unknown, unknown, unknown];
  };
  visibility: number;
}
/**
 * Someone else's lift at the same station, from the same clip. It is searched
 * and scored on its own, like the station's `task`.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PersonLift".
 */
export interface PersonLift {
  /**
   * Who it is in the clip, such as Worker 2
   */
  label: string;
  task: LiftTask;
  limits?: LayoutLimits2;
  result?: OptimiseResult | null;
}
/**
 * What the site allows. A missing field means the engine's default range.
 * To fix a value in place, set min equal to max.
 */
export interface LayoutLimits2 {
  pick_height_cm?: Range | null;
  pick_distance_cm?: Range | null;
  place_height_cm?: Range | null;
  place_distance_cm?: Range | null;
  turn_deg?: Range | null;
}
/**
 * One person's frames from a clip. They don't have to be lifting.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PostureRequest".
 */
export interface PostureRequest {
  /**
   * @minItems 2
   */
  frames: [PoseFrame, PoseFrame, ...PoseFrame[]];
  load_kg?: number;
  grip?: Grip2;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PostureSample".
 */
export interface PostureSample {
  seconds: number;
  score: number;
}
/**
 * How long someone spent at each REBA risk level. Seconds with no clear view
 * are left out, and never counted as low risk.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "PostureTime".
 */
export interface PostureTime {
  /**
   * @minItems 1
   */
  samples: [PostureSample, ...PostureSample[]];
  /**
   * REBA 1 to 3
   */
  low_seconds: number;
  /**
   * REBA 4 to 7
   */
  medium_seconds: number;
  /**
   * REBA 8 and above
   */
  high_seconds: number;
  /**
   * Back bent forward more than 60 degrees
   */
  bent_seconds: number;
  /**
   * An upper arm raised above 90 degrees
   */
  arms_up_seconds: number;
  worst: PoseFrame;
  worst_reba: Reba;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "ReplaySample".
 */
export interface ReplaySample {
  hour: number;
  lifts: number;
  damage: number;
  risk: number;
}
/**
 * What the search says while it runs. The first update has today's layout,
 * the last has the result, and the rest have one round of layouts each.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "SearchUpdate".
 */
export interface SearchUpdate {
  today?: Assessment | null;
  tested?: number;
  /**
   * How many of those tested are under both limits
   */
  under_limits?: number;
  /**
   * Some of this round's layouts, in the order they were tried
   */
  tried?: TriedLayout[];
  result?: OptimiseResult | null;
  /**
   * Why the search stopped. Nothing comes after this.
   */
  problem?: string | null;
}
/**
 * One layout from the search, with the worker who has it worst.
 *
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "TriedLayout".
 */
export interface TriedLayout {
  layout: Layout;
  /**
   * Label of the worker with the most damage
   */
  worker: string;
  lifting_index: number | null;
  /**
   * For that worker
   */
  damage: number;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "ShiftReplay".
 */
export interface ShiftReplay {
  worker: Worker;
  /**
   * @minItems 2
   */
  samples: [ReplaySample, ReplaySample, ...ReplaySample[]];
  /**
   * Damage at which risk reaches 50%
   */
  limit_damage: number;
  crosses_limit_at_hour: number | null;
  source: "sample" | "engine";
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "Station".
 */
export interface Station {
  name: string;
  site?: string;
  task: LiftTask;
  /**
   * @minItems 1
   */
  population: [Worker, ...Worker[]];
  limits?: LayoutLimits3;
  clip?: Clip | null;
  /**
   * @maxItems 2
   */
  others?: [] | [PersonLift] | [PersonLift, PersonLift];
  id: string;
  created_at: string;
  result?: OptimiseResult | null;
}
/**
 * What the site allows. A missing field means the engine's default range.
 * To fix a value in place, set min equal to max.
 */
export interface LayoutLimits3 {
  pick_height_cm?: Range | null;
  pick_distance_cm?: Range | null;
  place_height_cm?: Range | null;
  place_distance_cm?: Range | null;
  turn_deg?: Range | null;
}
/**
 * This interface was referenced by `ShiftTwin`'s JSON-Schema
 * via the `definition` "StationInput".
 */
export interface StationInput {
  name: string;
  site?: string;
  task: LiftTask;
  /**
   * @minItems 1
   */
  population: [Worker, ...Worker[]];
  limits?: LayoutLimits4;
  clip?: Clip | null;
  /**
   * @maxItems 2
   */
  others?: [] | [PersonLift] | [PersonLift, PersonLift];
}
/**
 * What the site allows. A missing field means the engine's default range.
 * To fix a value in place, set min equal to max.
 */
export interface LayoutLimits4 {
  pick_height_cm?: Range | null;
  pick_distance_cm?: Range | null;
  place_height_cm?: Range | null;
  place_distance_cm?: Range | null;
  turn_deg?: Range | null;
}
