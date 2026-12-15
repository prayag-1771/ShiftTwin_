import { cn } from "@/lib/cn";

/** A back, bending, in five vertebrae. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="8" fill="#e8693a" />
      <g fill="#171611">
        <rect x="8" y="22.5" width="8" height="3.6" rx="1.8" transform="rotate(4 12 24.3)" />
        <rect x="7.6" y="17.4" width="8" height="3.6" rx="1.8" transform="rotate(14 11.6 19.2)" />
        <rect x="9.2" y="12.4" width="8" height="3.6" rx="1.8" transform="rotate(34 13.2 14.2)" />
        <rect x="12.9" y="8.4" width="8" height="3.6" rx="1.8" transform="rotate(56 16.9 10.2)" />
        <rect x="18" y="6.4" width="8" height="3.6" rx="1.8" transform="rotate(78 22 8.2)" />
      </g>
    </svg>
  );
}
