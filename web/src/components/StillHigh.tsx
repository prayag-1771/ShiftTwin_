import { TriangleAlert } from "lucide-react";
import type { OptimiseResult } from "@/contracts/types";
import { stillHigh } from "@/lib/station";

/** Says so when the best layout found is still over a limit. */
export function StillHigh({ result, className = "" }: { result: OptimiseResult; className?: string }) {
  const reasons = stillHigh(result.after);
  const improved = result.changes.length > 0 && result.damage_cut_pct > 0;
  if (!reasons.length) return null;
  const list = reasons.length > 1 ? `${reasons.slice(0, -1).join(", ")} and ${reasons.at(-1)}` : reasons[0];
  return (
    <div className={`flex gap-3 rounded-lg border border-before/40 bg-before/6 px-4 py-3 text-[15px] ${className}`}>
      <TriangleAlert className="mt-0.5 size-4.5 shrink-0 text-before" aria-hidden />
      <p>
        <b className="font-semibold">{improved ? "Better, but not enough." : "Still too high."}</b>{" "}
        {improved ? "After the change" : "With these limits"}, {list}. Allow more of the station to
        move, or cut the load or the rate.
      </p>
    </div>
  );
}
