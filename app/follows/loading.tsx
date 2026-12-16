import { FollowsViewTemplateSkeleton } from "@/app/components/templates/FollowsViewTemplate";

export default function Loading() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Your follows</h1>
      <FollowsViewTemplateSkeleton />
    </main>
  );
}
