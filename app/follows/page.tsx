import { Suspense } from "react";
import type { Metadata } from "next";

import { FollowsViewTemplateSkeleton } from "@/app/components/templates/FollowsViewTemplate";

import { FollowsContent } from "./FollowsContent";

// Private, per-user page: never indexed. (The proxy already redirects signed-out visitors to
// /auth/signin?next=/follows — see PROTECTED_PREFIXES.)
export const metadata: Metadata = {
  title: "Your follows — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function FollowsPage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Your follows</h1>
      <Suspense fallback={<FollowsViewTemplateSkeleton />}>
        <FollowsContent />
      </Suspense>
    </main>
  );
}
