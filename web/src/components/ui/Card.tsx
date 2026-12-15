import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({
  title,
  note,
  action,
  children,
  className,
}: {
  title?: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-card border border-rule bg-card p-5 sm:p-6", className)}>
      {title && (
        <header className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="max-w-prose">
            <h2 className="text-lg font-semibold">{title}</h2>
            {note && <p className="mt-1 text-sm text-text-dim">{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
