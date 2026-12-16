import { HomeViewTemplateSkeleton } from "@/app/components/templates/HomeViewTemplate";

export default function HomeLoading() {
  return (
    <main className="bg-bg mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8">
      <div className="bg-surface-2 h-10 w-48 animate-pulse rounded" aria-hidden="true" />
      <HomeViewTemplateSkeleton />
    </main>
  );
}
