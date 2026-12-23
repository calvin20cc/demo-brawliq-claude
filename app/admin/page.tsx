import { Suspense } from "react";

import { AdminHome } from "./AdminHome";

export default function AdminPage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <Suspense
        fallback={<div aria-hidden="true" className="bg-surface-2 h-32 animate-pulse rounded" />}
      >
        <AdminHome />
      </Suspense>
    </main>
  );
}
