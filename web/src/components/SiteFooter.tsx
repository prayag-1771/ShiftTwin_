import Link from "next/link";
import { Mark } from "./Logo";

export function SiteFooter() {
  return (
    <footer className="no-print border-t border-ink-700 bg-ink-900 text-bone-dim">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <p className="flex items-center gap-2.5 font-display text-base font-semibold text-bone">
            <Mark className="size-6" /> ShiftTwin
          </p>
          <p className="mt-3">
            Built by Prayag, Rishabh, Arnav and Veer for the HealthTech Buildathon. It helps you
            compare station layouts. It does not replace an ergonomist, and it makes no medical
            claims.
          </p>
        </div>
        <nav aria-label="Footer" className="flex gap-6">
          <Link href="/stations" className="hover:text-bone">Stations</Link>
          <Link href="/method" className="hover:text-bone">Method</Link>
          <a href="https://github.com/prayag-1771/ShiftTwin" className="hover:text-bone">Code</a>
        </nav>
      </div>
    </footer>
  );
}
