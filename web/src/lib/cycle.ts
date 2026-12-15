/** The timing of one lift, shared by the 3D stage and the stick workers. */
import type { Keyframe } from "@/contracts/types";

/** When each pose is reached in one lift cycle: stand, pick, lift, place, stand. */
export const AT = [0, 0.3, 0.5, 0.75, 1];
export const PICK = AT[1];
export const PLACE = AT[3];

export const smooth = (u: number) => u * u * (3 - 2 * u);

/** Which two poses a moment falls between, and how far along it is. */
export function segment(phase: number): { i: number; u: number } {
  const i = Math.min(3, Math.max(0, AT.findIndex((at) => at > phase) - 1));
  const at = phase >= 1 ? 3 : i;
  const u = Math.min(1, Math.max(0, (phase - AT[at]) / (AT[at + 1] - AT[at])));
  // Speed carries through the middle of the lift instead of stopping there.
  const eased = at === 1 ? u * u : at === 2 ? 1 - (1 - u) ** 2 : smooth(u);
  return { i: at, u: eased };
}

/** How much of the step round to the place point has been taken. */
export function stepAt(phase: number): number {
  const { i, u } = segment(phase);
  return i === 2 ? smooth(u) : i === 3 ? 1 - u : 0;
}

/** Stand, pick, lift, place, stand, whatever extra frames the engine adds. */
export function fivePoses(frames: Keyframe[]): Keyframe[] {
  const find = (phase: Keyframe["phase"]) => frames.find((f) => f.phase === phase);
  const stand = find("stand") ?? frames[0];
  const pick = find("pick") ?? frames[0];
  const place = find("place") ?? frames[frames.length - 1];
  const last = [...frames].reverse().find((f) => f.phase === "stand") ?? stand;
  return [stand, pick, find("lift") ?? pick, place, last];
}
