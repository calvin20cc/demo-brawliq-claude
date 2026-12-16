import { Suspense } from "react";
import type { Metadata } from "next";

import { HomeViewTemplateSkeleton } from "@/app/components/templates/HomeViewTemplate";

import { HomeContent } from "./HomeContent";

// Private, per-user page: never indexed. (The proxy already redirects signed-out visitors to
// /auth/signin?next=/home — see PROTECTED_PREFIXES.)
export const metadata: Metadata = {
  title: "Your home — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function HomePage() {
  return (
    <main className="bg-bg mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Your home</h1>
      <Suspense fallback={<HomeViewTemplateSkeleton />}>
        <HomeContent />
      </Suspense>
    </main>
  );
}
