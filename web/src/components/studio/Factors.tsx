import { Dumbbells } from "@/components/charts/Dumbbells";
import type { Assessment, NioshPoint } from "@/contracts/types";
import { harderEnd } from "@/lib/station";

const NAMES: [keyof Omit<NioshPoint, "rwl_kg">, string][] = [
  ["hm", "Reach"],
  ["vm", "Height"],
  ["dm", "Travel"],
  ["am", "Twist"],
  ["fm", "Rate and hours"],
  ["cm", "Grip"],
];

/** Which part of the lift costs the most, by the NIOSH equation. Both sides show
    the end that is harder today. Comparing two different ends would mix them up. */
export function Factors({ before, after }: { before: Assessment; after: Assessment }) {
  const end = harderEnd(before.layout, before);
  const at = ({ niosh }: Assessment) => (end === "pick" ? niosh.origin : niosh.destination);
  const b = at(before);
  const a = at(after);
  return (
    <>
      <Dumbbells
        max={1}
        rows={NAMES.map(([key, label]) => ({
          key,
          label,
          before: b[key],
          after: a[key],
          shown: (v) => v.toFixed(2),
        }))}
      />
      <p className="mt-4 text-sm text-text-dim">
        This is the {end} point, the harder end today. The equation starts at 23 kg and multiplies it
        by each of these. That leaves a recommended weight of <b className="font-semibold text-text">{b.rwl_kg.toFixed(1)} kg</b> today and{" "}
        <b className="font-semibold text-text">{a.rwl_kg.toFixed(1)} kg</b> after.
      </p>
    </>
  );
}
