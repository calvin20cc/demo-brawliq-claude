/**
 * Join class-name parts, dropping falsy values (Story 1.5).
 *
 * Intentionally dependency-free: the repo does not (yet) pull in clsx /
 * tailwind-merge, so this is the minimal helper the foundational components
 * use to compose conditional Tailwind utilities. If/when shadcn/ui is adopted,
 * swap this for the clsx + tailwind-merge `cn` without changing call sites.
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
