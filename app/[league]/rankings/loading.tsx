import { RankingsPageTemplateSkeleton } from "@/app/components/templates/RankingsPageTemplate";

export default function RankingsLoading() {
  return (
    <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
      <RankingsPageTemplateSkeleton />
    </main>
  );
}
