import { EventPageTemplateSkeleton } from "@/app/components/templates/EventPageTemplate";

export default function EventPageLoading() {
  return (
    <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
      <EventPageTemplateSkeleton />
    </main>
  );
}
