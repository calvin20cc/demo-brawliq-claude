"use client";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-text-muted">Something went wrong loading this comparison.</p>
      <button type="button" onClick={reset} className="text-brand-gold underline text-body-sm">
        Try again
      </button>
    </div>
  );
}
