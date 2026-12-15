import { ButtonLink } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-28">
      <h1 className="text-4xl font-semibold">There&apos;s no page here</h1>
      <p className="mt-4 text-lg text-text-dim">The link may be old, or it may have a typo.</p>
      <ButtonLink href="/" className="mt-8">
        Go to the start
      </ButtonLink>
    </div>
  );
}
