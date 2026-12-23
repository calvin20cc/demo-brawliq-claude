export default function Loading() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <div aria-hidden="true" className="bg-surface-2 h-9 w-48 animate-pulse rounded" />
      <div aria-hidden="true" className="bg-surface-2 h-40 animate-pulse rounded" />
    </main>
  );
}
