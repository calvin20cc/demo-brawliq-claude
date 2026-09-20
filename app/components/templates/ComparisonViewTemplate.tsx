import { cn } from "@/app/lib/utils/cn";

import { ComparisonView, ComparisonViewSkeleton } from "@/app/components/composite/ComparisonView";
import type { ComparisonViewProps } from "@/app/components/composite/ComparisonView";

export type ComparisonViewTemplateProps = ComparisonViewProps & { className?: string };

export function ComparisonViewTemplate({ className, ...props }: ComparisonViewTemplateProps) {
  return (
    <main className={cn("mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8", className)}>
      <ComparisonView {...props} />
    </main>
  );
}

export function ComparisonViewTemplateSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8">
      <ComparisonViewSkeleton />
    </main>
  );
}
