import { cn } from "@/lib/cn";

/** Marks numbers that nobody has calculated yet. */
export function SampleBadge({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <span
      title="Example numbers that show how ShiftTwin works. They are not a measured result."
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full whitespace-nowrap border border-dashed px-2.5 text-xs font-medium",
        dark ? "border-bone-dim/60 text-bone-dim" : "border-text-dim/60 text-text-dim",
        className,
      )}
    >
      Sample data
    </span>
  );
}
