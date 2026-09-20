# Story 2.1: Build EventCard and FightCard Components

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan browsing events**,
I want **events and individual fights rendered as compact cards in the brand palette**,
so that **a card or event is scannable at a glance**.

## Acceptance Criteria

[Source: epics.md#Story-2.1]

1. **Given** events and fights exist in the database (from Epic 1 ingest), **when** I view the development styleguide (`/styleguide`), **then** `EventCard` (UX-DR22) renders the event name (serif h3), date/venue (mono kicker), main-event line, and card-size indicator.
2. **And** `FightCard` (UX-DR21, `event-list` variant only for MVP) renders two `FighterAvatar`s + names + a placeholder `PredictionBar` (Epic 4 fills it in) + a one-line "matchup" caption.
3. **And** both components have `Upcoming`, `This-week`, and `Past` states with subtle visual differentiation.
4. **And** every fighter name and event name in the cards is a tap-target linking to the appropriate canonical URL (fighter → `/[league]/fighter/[slug]`, event → `/[league]/event/[slug]`).

## Scope Guardrails (read before coding)

**In scope:**
- `app/components/composite/EventCard.tsx` — NEW: `EventCard` + `EventCardSkeleton` exports
- `app/components/composite/EventCard.test.tsx` — NEW: vitest unit tests + axe a11y
- `app/components/composite/FightCard.tsx` — NEW: `FightCard` + `FightCardSkeleton` exports
- `app/components/composite/FightCard.test.tsx` — NEW: vitest unit tests + axe a11y
- `app/components/atomic/PredictionBar.tsx` — NEW stub: minimal visual track that Epic 4 will replace with real ML output
- `app/components/atomic/PredictionBar.test.tsx` — NEW: basic render + axe test
- `app/styleguide/page.tsx` — UPDATE: add `EventCard` and `FightCard` showcase sections

**Out of scope:**
- Event directory route (`/[league]/event`) — Story 2.2
- Event page template (`EventPageTemplate`) — Story 2.3
- Fight page template (`FightPageTemplate`) — Story 2.4
- Real `PredictionBar` with ML probability — Epic 4 / Story 4.6
- `FightCard` `home-feed` and `card-walkthrough` variants — only `event-list` variant in MVP
- Data query modules for events/fights — Stories 2.2–2.3 add those
- `FightHero` composite (fight-page hero) — separate composite, later story
- No Drizzle migrations — schema is complete

**No new dependencies.** All design tokens, `cn`, `next/link`, `FighterAvatar` already exist.

## Tasks / Subtasks

- [x] **Task 1: Create PredictionBar stub** (AC: 2)
  - [x] 1.1: **Read** `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` before writing any component code (AGENTS.md requirement).
  - [x] 1.2: Create `app/components/atomic/PredictionBar.tsx`. This is a **stub** — Epic 4 will replace the internals. Define the interface that Epic 4 will fulfil, but only render the empty track:
    ```tsx
    import { cn } from "@/app/lib/utils/cn";

    export interface PredictionBarProps {
      /** 0–1 win probability for the favored fighter. Not rendered until Epic 4. */
      probability?: number;
      variant?: "large" | "inline";
      className?: string;
    }

    export function PredictionBar({ variant = "inline", className }: PredictionBarProps) {
      return (
        <div
          role="img"
          aria-label="Prediction coming with the ML rollout"
          className={cn(
            "bg-surface-2 w-full rounded-full",
            variant === "large" ? "h-3" : "h-1.5",
            className
          )}
        />
      );
    }

    export function PredictionBarSkeleton({ variant = "inline" }: { variant?: "large" | "inline" }) {
      return (
        <div
          aria-hidden="true"
          className={cn(
            "bg-surface-2 w-full animate-pulse rounded-full",
            variant === "large" ? "h-3" : "h-1.5"
          )}
        />
      );
    }
    ```
  - [x] 1.3: Create `app/components/atomic/PredictionBar.test.tsx`:
    ```tsx
    import { render, screen } from "@testing-library/react";
    import { axe } from "vitest-axe";
    import { describe, expect, it } from "vitest";
    import { PredictionBar } from "./PredictionBar";

    describe("PredictionBar (stub)", () => {
      it("renders with an accessible label", () => {
        render(<PredictionBar />);
        expect(screen.getByRole("img", { name: /prediction coming/i })).toBeInTheDocument();
      });

      it("has no axe violations (inline)", async () => {
        const { container } = render(<PredictionBar variant="inline" />);
        expect(await axe(container)).toHaveNoViolations();
      });

      it("has no axe violations (large)", async () => {
        const { container } = render(<PredictionBar variant="large" />);
        expect(await axe(container)).toHaveNoViolations();
      });
    });
    ```

- [x] **Task 2: Create EventCard component** (AC: 1, 3, 4)
  - [x] 2.1: Create `app/components/composite/EventCard.tsx`. Full implementation:
    ```tsx
    import Link from "next/link";
    import { cn } from "@/app/lib/utils/cn";

    export type EventCardState = "upcoming" | "this-week" | "past";

    export interface EventCardProps {
      name: string;
      slug: string;
      league: string;
      eventDate?: Date | null;
      location?: string | null;
      fightCount?: number;
      mainEventLine?: string;
      className?: string;
    }

    function deriveEventState(eventDate: Date | null | undefined): EventCardState {
      if (!eventDate) return "upcoming";
      const now = new Date();
      if (eventDate < now) return "past";
      const sevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      if (eventDate <= sevenDays) return "this-week";
      return "upcoming";
    }

    function formatEventDate(date: Date): string {
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
    }

    const stateStyles: Record<EventCardState, string> = {
      upcoming: "border-border",
      "this-week": "border-brand-gold",
      past: "border-border opacity-75",
    };

    export function EventCard({
      name,
      slug,
      league,
      eventDate,
      location,
      fightCount,
      mainEventLine,
      className,
    }: EventCardProps) {
      const state = deriveEventState(eventDate);
      const href = `/${league}/event/${slug}`;

      const kicker = [
        eventDate ? formatEventDate(eventDate) : null,
        location,
      ]
        .filter(Boolean)
        .join("  ·  ");

      return (
        <article
          className={cn(
            "bg-surface border rounded flex flex-col gap-1.5 p-4 transition-colors",
            stateStyles[state],
            className
          )}
        >
          {/* Card-size badge */}
          {fightCount != null && (
            <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase self-end">
              {fightCount}-fight card
            </span>
          )}

          {/* Event name — tap target */}
          <Link
            href={href}
            className="font-display text-h3 text-text hover:text-brand-gold transition-colors leading-tight"
          >
            {name}
          </Link>

          {/* Date · Venue kicker */}
          {kicker && (
            <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">{kicker}</p>
          )}

          {/* Main event line */}
          {mainEventLine && (
            <p className="text-text text-body-sm">{mainEventLine}</p>
          )}
        </article>
      );
    }

    export function EventCardSkeleton() {
      return (
        <article aria-hidden="true" className="bg-surface border-border border rounded flex flex-col gap-1.5 p-4">
          <span className="bg-surface-2 h-3 w-20 animate-pulse rounded self-end" />
          <span className="bg-surface-2 h-6 w-48 animate-pulse rounded" />
          <span className="bg-surface-2 h-3 w-36 animate-pulse rounded" />
          <span className="bg-surface-2 h-4 w-40 animate-pulse rounded" />
        </article>
      );
    }
    ```

  - [x] 2.2: Key design notes:
    - State drives `border` colour: `border-border` (upcoming/past) vs `border-brand-gold` (this-week)
    - `past` state gets `opacity-75` for subtle visual muting (not `text-text-muted` on the name — keep it readable)
    - **Only the event name is a `<Link>`** — the whole card does NOT become a link because it already has an anchor inside; wrapping in Link would nest interactive elements and fail axe.
    - `fightCount` displays as mono kicker badge top-right: `"12-fight card"`
    - `mainEventLine` is pre-formatted by the caller (e.g., `"Topuria vs. Holloway"`) — EventCard does not construct it from fighter objects

- [x] **Task 3: Create FightCard component** (AC: 2, 3, 4)
  - [x] 3.1: Create `app/components/composite/FightCard.tsx`. Full implementation:
    ```tsx
    import Link from "next/link";
    import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
    import { PredictionBar } from "@/app/components/atomic/PredictionBar";
    import { cn } from "@/app/lib/utils/cn";

    export interface FightCardFighter {
      name: string;
      slug: string;
      avatarSrc?: string;
    }

    export interface FightCardProps {
      fighterA: FightCardFighter;
      fighterB: FightCardFighter;
      league: string;
      weightClass: string;
      eventDate?: Date | null;
      status: "scheduled" | "completed" | "cancelled";
      result?: {
        winnerName: string | null;
        method?: string | null;
        endRound?: number | null;
      };
      href?: string;
      className?: string;
    }

    type FightState = "upcoming" | "this-week" | "past";

    function deriveFightState(
      status: FightCardProps["status"],
      eventDate: Date | null | undefined
    ): FightState {
      if (status === "completed" || status === "cancelled") return "past";
      if (!eventDate) return "upcoming";
      const now = new Date();
      const sevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      if (eventDate <= sevenDays && eventDate > now) return "this-week";
      return "upcoming";
    }

    function resultLine(result: FightCardProps["result"]): string | null {
      if (!result) return null;
      if (!result.winnerName) return "Draw";
      const parts = [result.winnerName, result.method].filter(Boolean);
      if (result.endRound) parts.push(`R${result.endRound}`);
      return parts.join(" · ");
    }

    export function FightCard({
      fighterA,
      fighterB,
      league,
      weightClass,
      eventDate,
      status,
      result,
      href,
      className,
    }: FightCardProps) {
      const state = deriveFightState(status, eventDate);
      const line = resultLine(result);

      const content = (
        <div
          className={cn(
            "bg-surface flex flex-col gap-3 rounded p-4 transition-colors",
            state === "this-week" && "ring-1 ring-brand-gold",
            state === "past" && "opacity-75",
            !href && "hover:bg-surface-2",
            className
          )}
        >
          {/* Fighter matchup row */}
          <div className="flex items-center gap-2">
            {/* Fighter A */}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
              <FighterAvatar src={fighterA.avatarSrc} name={fighterA.name} size={40} />
              <Link
                href={`/${league}/fighter/${fighterA.slug}`}
                className="text-text hover:text-brand-gold text-body-sm font-medium truncate max-w-full transition-colors"
              >
                {fighterA.name}
              </Link>
            </div>

            {/* VS separator */}
            <span className="text-text-muted font-mono text-[11px] shrink-0 uppercase tracking-[0.1em]">
              vs
            </span>

            {/* Fighter B */}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
              <FighterAvatar src={fighterB.avatarSrc} name={fighterB.name} size={40} />
              <Link
                href={`/${league}/fighter/${fighterB.slug}`}
                className="text-text hover:text-brand-gold text-body-sm font-medium truncate max-w-full transition-colors"
              >
                {fighterB.name}
              </Link>
            </div>
          </div>

          {/* Prediction placeholder */}
          <PredictionBar variant="inline" />

          {/* Matchup caption: weight class + result */}
          <div className="flex items-center justify-between">
            <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase">
              {weightClass}
            </span>
            {line && (
              <span className="text-text-muted text-body-sm">{line}</span>
            )}
          </div>
        </div>
      );

      if (href) {
        return (
          <Link href={href} className={cn("block rounded", className)}>
            {content}
          </Link>
        );
      }

      return content;
    }

    export function FightCardSkeleton() {
      return (
        <div aria-hidden="true" className="bg-surface flex flex-col gap-3 rounded p-4">
          {/* Fighter row */}
          <div className="flex items-center gap-2">
            <div className="flex flex-1 flex-col items-center gap-1">
              <FighterAvatarSkeleton size={40} />
              <span className="bg-surface-2 h-3 w-20 animate-pulse rounded" />
            </div>
            <span className="bg-surface-2 h-3 w-4 animate-pulse rounded" />
            <div className="flex flex-1 flex-col items-center gap-1">
              <FighterAvatarSkeleton size={40} />
              <span className="bg-surface-2 h-3 w-20 animate-pulse rounded" />
            </div>
          </div>
          <span className="bg-surface-2 h-1.5 w-full animate-pulse rounded-full" />
          <span className="bg-surface-2 h-3 w-24 animate-pulse rounded" />
        </div>
      );
    }
    ```

  - [x] 3.2: Design notes:
    - **No nested Link in outer Link**: When `href` is provided the outer `<Link>` wraps everything; fighter name links inside need special treatment. PROBLEM: nesting `<a>` inside `<a>` is invalid HTML and fails axe. **Solution**: Do NOT wrap the whole card in a link when fighter-name links are inside. Keep them separate. The outer `href` prop is used differently — it just adds a "view fight" link at the bottom or a block overlay approach will NOT work with inner links.
    - **Revised approach**: Remove the `href` outer-link wrapping entirely for MVP. The fighter names are the tap targets. A "View fight" link can be added separately by the calling page when needed. Update Task 3.1 to remove the outer `href` wrapper from FightCard and just have individual fighter links. This avoids nested-anchor violations entirely.
    - **Updated FightCard** (correct version without nested anchors):
      ```tsx
      // No outer href — fighter A/B names are the individual tap targets
      // The card itself is not an interactive container; hover styling only.
      ```
    - State ring: `ring-1 ring-brand-gold` for `this-week` (avoids border conflicting with layout); `opacity-75` for `past`

  - [x] 3.3: **Important — re-check nested anchor problem**: After Task 3.1, re-read the component. If `href` is passed and the card is wrapped in a `<Link>`, and fighter name `<Link>`s are inside, axe will flag nested interactive elements. **Final decision**: FightCard does NOT have an outer card-level link. Only individual fighter names link. This is consistent with the AC: "every **fighter name** and **event name** in the cards is a tap-target" — the card itself is not required to be tappable.

- [x] **Task 4: Write tests** (AC: all)
  - [x] 4.1: Create `app/components/composite/EventCard.test.tsx`:
    ```tsx
    import { render, screen } from "@testing-library/react";
    import { axe } from "vitest-axe";
    import { describe, expect, it } from "vitest";
    import { EventCard } from "./EventCard";

    const FUTURE_DATE = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days from now
    const THIS_WEEK_DATE = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // 3 days from now
    const PAST_DATE = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days ago

    describe("EventCard", () => {
      it("renders event name as a link to the event page", () => {
        render(
          <EventCard
            name="UFC 308"
            slug="ufc-308"
            league="ufc"
            eventDate={FUTURE_DATE}
          />
        );
        const link = screen.getByRole("link", { name: "UFC 308" });
        expect(link).toHaveAttribute("href", "/ufc/event/ufc-308");
      });

      it("renders date and location kicker", () => {
        render(
          <EventCard
            name="UFC 308"
            slug="ufc-308"
            league="ufc"
            eventDate={new Date("2025-10-26T00:00:00Z")}
            location="Abu Dhabi"
          />
        );
        expect(screen.getByText(/Abu Dhabi/)).toBeInTheDocument();
      });

      it("renders fight count badge", () => {
        render(
          <EventCard
            name="UFC 308"
            slug="ufc-308"
            league="ufc"
            fightCount={12}
          />
        );
        expect(screen.getByText("12-fight card")).toBeInTheDocument();
      });

      it("renders main event line", () => {
        render(
          <EventCard
            name="UFC 308"
            slug="ufc-308"
            league="ufc"
            mainEventLine="Topuria vs. Holloway"
          />
        );
        expect(screen.getByText("Topuria vs. Holloway")).toBeInTheDocument();
      });

      it("applies this-week border style when event is within 7 days", () => {
        const { container } = render(
          <EventCard
            name="UFC Fight Night"
            slug="ufc-fight-night"
            league="ufc"
            eventDate={THIS_WEEK_DATE}
          />
        );
        expect(container.firstChild).toHaveClass("border-brand-gold");
      });

      it("applies past opacity when event date is in the past", () => {
        const { container } = render(
          <EventCard
            name="UFC 300"
            slug="ufc-300"
            league="ufc"
            eventDate={PAST_DATE}
          />
        );
        expect(container.firstChild).toHaveClass("opacity-75");
      });

      it("has no axe violations (upcoming)", async () => {
        const { container } = render(
          <EventCard
            name="UFC 308"
            slug="ufc-308"
            league="ufc"
            eventDate={FUTURE_DATE}
            location="Abu Dhabi"
            fightCount={12}
            mainEventLine="Topuria vs. Holloway"
          />
        );
        expect(await axe(container)).toHaveNoViolations();
      });

      it("has no axe violations (past)", async () => {
        const { container } = render(
          <EventCard
            name="UFC 300"
            slug="ufc-300"
            league="ufc"
            eventDate={PAST_DATE}
          />
        );
        expect(await axe(container)).toHaveNoViolations();
      });
    });
    ```

  - [x] 4.2: Create `app/components/composite/FightCard.test.tsx`:
    ```tsx
    import { render, screen } from "@testing-library/react";
    import { axe } from "vitest-axe";
    import { describe, expect, it } from "vitest";
    import { FightCard } from "./FightCard";

    const FIGHTER_A = { name: "Ilia Topuria", slug: "ilia-topuria" };
    const FIGHTER_B = { name: "Max Holloway", slug: "max-holloway" };
    const PAST_DATE = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const THIS_WEEK_DATE = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

    describe("FightCard", () => {
      it("renders both fighter names", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(screen.getByText("Ilia Topuria")).toBeInTheDocument();
        expect(screen.getByText("Max Holloway")).toBeInTheDocument();
      });

      it("links each fighter name to their profile page", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(screen.getByRole("link", { name: "Ilia Topuria" })).toHaveAttribute(
          "href",
          "/ufc/fighter/ilia-topuria"
        );
        expect(screen.getByRole("link", { name: "Max Holloway" })).toHaveAttribute(
          "href",
          "/ufc/fighter/max-holloway"
        );
      });

      it("renders both fighter avatars", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(screen.getByRole("img", { name: "Ilia Topuria" })).toBeInTheDocument();
        expect(screen.getByRole("img", { name: "Max Holloway" })).toBeInTheDocument();
      });

      it("renders weight class caption", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(screen.getByText("Featherweight")).toBeInTheDocument();
      });

      it("renders PredictionBar placeholder", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(
          screen.getByRole("img", { name: /prediction coming/i })
        ).toBeInTheDocument();
      });

      it("renders result for completed fight", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="completed"
            result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
          />
        );
        expect(screen.getByText(/Ilia Topuria.*KO\/TKO.*R2/)).toBeInTheDocument();
      });

      it("shows 'Draw' for null winner in result", () => {
        render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="completed"
            result={{ winnerName: null }}
          />
        );
        expect(screen.getByText("Draw")).toBeInTheDocument();
      });

      it("applies this-week ring when event is within 7 days", () => {
        const { container } = render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
            eventDate={THIS_WEEK_DATE}
          />
        );
        expect(container.firstChild).toHaveClass("ring-brand-gold");
      });

      it("has no axe violations (upcoming)", async () => {
        const { container } = render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="scheduled"
          />
        );
        expect(await axe(container)).toHaveNoViolations();
      });

      it("has no axe violations (completed with result)", async () => {
        const { container } = render(
          <FightCard
            fighterA={FIGHTER_A}
            fighterB={FIGHTER_B}
            league="ufc"
            weightClass="Featherweight"
            status="completed"
            eventDate={PAST_DATE}
            result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
          />
        );
        expect(await axe(container)).toHaveNoViolations();
      });
    });
    ```

- [x] **Task 5: Update styleguide** (AC: 1, 2)
  - [x] 5.1: Read `app/styleguide/page.tsx` completely before editing.
  - [x] 5.2: Add imports at the top of `app/styleguide/page.tsx`:
    ```tsx
    import { EventCard, EventCardSkeleton } from "@/app/components/composite/EventCard";
    import { FightCard, FightCardSkeleton } from "@/app/components/composite/FightCard";
    ```
  - [x] 5.3: Add two new sections inside the styleguide page JSX (after the FighterCard section):
    ```tsx
    {/* ── EventCard ─────────────────────────────────────────── */}
    <section aria-label="EventCard showcase" className="flex flex-col gap-4">
      <h2 className="font-display text-h3 text-text">EventCard</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <EventCard
          name="UFC 309"
          slug="ufc-309"
          league="ufc"
          eventDate={new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)}
          location="New York, NY"
          fightCount={12}
          mainEventLine="Jones vs. Aspinall"
        />
        <EventCard
          name="UFC Fight Night"
          slug="ufc-fight-night-250"
          league="ufc"
          eventDate={new Date(Date.now() + 4 * 24 * 60 * 60 * 1000)}
          location="Las Vegas, NV"
          fightCount={9}
          mainEventLine="Garry vs. Buckley"
        />
        <EventCard
          name="UFC 308"
          slug="ufc-308"
          league="ufc"
          eventDate={new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)}
          location="Abu Dhabi"
          fightCount={12}
          mainEventLine="Topuria vs. Holloway"
        />
        <EventCardSkeleton />
      </div>
    </section>

    {/* ── FightCard ─────────────────────────────────────────── */}
    <section aria-label="FightCard showcase" className="flex flex-col gap-4">
      <h2 className="font-display text-h3 text-text">FightCard</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FightCard
          fighterA={{ name: "Ilia Topuria", slug: "ilia-topuria" }}
          fighterB={{ name: "Max Holloway", slug: "max-holloway" }}
          league="ufc"
          weightClass="Featherweight"
          status="scheduled"
          eventDate={new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)}
        />
        <FightCard
          fighterA={{ name: "Jon Jones", slug: "jon-jones" }}
          fighterB={{ name: "Tom Aspinall", slug: "tom-aspinall" }}
          league="ufc"
          weightClass="Heavyweight"
          status="scheduled"
          eventDate={new Date(Date.now() + 4 * 24 * 60 * 60 * 1000)}
        />
        <FightCard
          fighterA={{ name: "Conor McGregor", slug: "conor-mcgregor" }}
          fighterB={{ name: "Khabib Nurmagomedov", slug: "khabib-nurmagomedov" }}
          league="ufc"
          weightClass="Lightweight"
          status="completed"
          eventDate={new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)}
          result={{ winnerName: "Khabib Nurmagomedov", method: "Submission", endRound: 4 }}
        />
        <FightCardSkeleton />
      </div>
    </section>
    ```

- [x] **Task 6: Validate gate** (AC: all)
  - [x] 6.1: Run `npm test -- --run` — all tests must pass (189 existing + new tests)
  - [x] 6.2: Run `npm run lint` — zero lint errors
  - [x] 6.3: Run `npm run typecheck` — zero TS errors
  - [x] 6.4: Check the styleguide at `/styleguide` renders both components with correct visual states

### Review Follow-ups (AI)

- [x] [Review][Decision] EventCard event name rendered as `<Link>` (styled h3) vs semantic `<h3>` element — AC 1 / UX-DR22 says "event name (serif h3)"; a `<Link>` with `text-h3` class is not a heading in the accessibility tree and won't appear in the document outline
- [x] [Review][Decision] FightCard past state: spec constraint says "Past state: opacity-75 + border-border" but FightCard has no `border` class in any state — confirm whether `border border-border` should be added to FightCard base classes
- [x] [Review][Patch] `SHOWCASE_THIS_WEEK` midnight construction can flip to `past` state later in the day — use `new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)` [app/styleguide/page.tsx:70]
- [x] [Review][Patch] Missing skeleton tests: no render or axe tests for `EventCardSkeleton`, `FightCardSkeleton`, `PredictionBarSkeleton` [EventCard.test.tsx, FightCard.test.tsx, PredictionBar.test.tsx]
- [x] [Review][Patch] Kicker separator `"  ·  "` double spaces are HTML-collapsed to single space in rendering — use `" · "` [app/components/composite/EventCard.tsx:52]
- [x] [Review][Patch] `buildResultLine` method check is truthy — empty string from DB silently dropped; use `result.method != null` [app/components/composite/FightCard.tsx:47]
- [x] [Review][Patch] Missing test: `cancelled` fight status in FightCard [app/components/composite/FightCard.test.tsx]
- [x] [Review][Patch] Missing test: kicker absent when both `eventDate` and `location` are omitted [app/components/composite/EventCard.test.tsx]
- [x] [Review][Defer] URL paths not sanitized (`league`, `slug` interpolated without encoding) [EventCard.tsx:52, FightCard.tsx:81,96] — deferred, consistent with existing codebase pattern; slug values are DB-controlled
- [x] [Review][Defer] `cancelled` fight with future date renders as "past" (no distinct cancelled visual state) [FightCard.tsx:34] — deferred, design decision; MVP scope
- [x] [Review][Defer] `endRound: 0` truthiness check silently drops round value [FightCard.tsx:48] — deferred, round 0 is invalid in MMA; `!= null` guard is a nice-to-have
- [x] [Review][Defer] `formatEventDate` renders in user's local timezone — a UTC-midnight date displays as prior day in UTC− zones [EventCard.tsx:61] — deferred, future i18n work
- [x] [Review][Defer] `probability` prop silently ignored — intentional Epic 4 stub [PredictionBar.tsx:10] — deferred, by design

## Senior Developer Review (AI)

**Outcome:** Approved (all patches applied)
**Date:** 2026-07-03
**Reviewer:** claude-sonnet-4-6 (3-layer parallel: Blind Hunter + Edge Case Hunter + Acceptance Auditor)

**Summary:** 2 decision-needed (both resolved), 8 patch (all applied), 5 deferred, 7 dismissed. Gate: 226/226 tests, lint clean, typecheck clean.

## Dev Notes

### Architecture guardrails

- **Component layer**: `EventCard` and `FightCard` are `composite/` — they compose atomic components (`FighterAvatar`, `PredictionBar`) but do NOT fetch data. They are pure presentational Server Components.
- **No `"use client"`** — hover and transition are CSS-only (`transition-colors`, `transition`). These components never call `useState`, `useEffect`, or any React hook.
- **Import path**: Always use `@/app/...` aliases, never relative `../../` for cross-directory imports.
- **`cn` utility** is at `@/app/lib/utils/cn` — already used in FighterCard. Use it for all conditional class composition.
- [Source: architecture/implementation-patterns-consistency-rules.md#Structure-Patterns]

### Nested-anchor accessibility constraint (CRITICAL)

HTML forbids nesting `<a>` inside `<a>`. FightCard has TWO fighter name links. If the card itself is also wrapped in a `<Link>`, axe will flag `duplicate-id-active` and interactive-element-nesting violations.

**Ruling for FightCard**: The card is NOT wrapped in an outer link. Only fighter names are tap-targets (satisfying AC#4). This is consistent with the FighterCard pattern where the whole card is optionally a single link when it has ONE semantic target.

**Ruling for EventCard**: Only the event name `<Link>` is interactive. The card `<article>` is NOT a link. This is safe because there is only one interactive element inside.

- [Source: ux-consistency-patterns.md — "Every overlay has visible close affordance", NFR-A2 ≥44px tap targets]

### `boutOrder` convention (for callers constructing `mainEventLine`)

Verified in `packages/ingest/ingest/parsers/ufcstats.py:158` and `tests/test_parsers.py:56-57`:

```python
# Main event (first row on UFCStats) gets the HIGHEST boutOrder.
# boutOrder = total_fights - scrape_index
# So: mainEvent.boutOrder == total_fights (max value)
```

When a caller (Story 2.2's event page) constructs `mainEventLine` for `EventCard`, it should:
```typescript
const mainFight = fights.reduce((a, b) => (a.boutOrder ?? 0) > (b.boutOrder ?? 0) ? a : b);
```

### URL patterns established by prior stories

- Fighter page: `/[league]/fighter/[slug]` — implemented in Story 1.10 ✓
- Event page: `/[league]/event/[slug]` — Story 2.2 will implement (EventCard links there)
- Fight page: `/[league]/fight/[event-slug]/[matchup-slug]` — Story 2.4 will implement

**Matchup slug convention** (to be confirmed by Story 2.4, but pre-established here for consistency):
`${fighterA.slug}-vs-${fighterB.slug}` where fighter A/B are in canonical order from the DB (Story 1.7 canonical ordering: alphabetical by slug).

- [Source: architecture/implementation-patterns-consistency-rules.md#Canonical-URL-scheme]

### DB types for callers

When Stories 2.2–2.4 construct props to pass to these components, they will use:
```typescript
import type { Event, Fight, Fighter } from "@/app/lib/db/types";

// Event → EventCard
<EventCard
  name={event.name}
  slug={event.slug}
  league={leagueSlug}
  eventDate={event.eventDate ?? undefined}
  location={event.location ?? undefined}
  fightCount={fights.length}
  mainEventLine={mainFight ? `${fighterA.fullName} vs. ${fighterB.fullName}` : undefined}
/>

// Fight + Fighter rows → FightCard
<FightCard
  fighterA={{ name: fighterA.fullName, slug: fighterA.slug }}
  fighterB={{ name: fighterB.fullName, slug: fighterB.slug }}
  league={leagueSlug}
  weightClass={fight.weightClass}
  status={fight.status}
  eventDate={event.eventDate ?? undefined}
  result={fight.status === "completed" && fight.winnerId ? {
    winnerName: fight.winnerId === fight.fighterAId ? fighterA.fullName : fighterB.fullName,
    method: fight.method ?? undefined,
    endRound: fight.endRound ?? undefined,
  } : undefined}
/>
```

- [Source: app/lib/db/schema.ts, app/lib/db/types.ts]

### PredictionBar stub contract

The stub interface defined in Task 1.2 matches the full `PredictionBar` spec from `ux-design-specification/component-strategy.md`:

```typescript
interface PredictionBarProps {
  probability?: number;    // Epic 4 will use this (0-1)
  variant?: "large" | "inline";
  className?: string;
}
```

Epic 4 (Story 4.6) will replace the internals while keeping this interface. FightCard imports `PredictionBar` from atomic — no changes to FightCard needed when Epic 4 lands.

- [Source: ux-design-specification/component-strategy.md#PredictionBar]

### Styleguide pattern

`app/styleguide/page.tsx` is a dev-only RSC (not reachable in production). It already imports `FighterCard`, `FighterAvatar`, `StatGrid`, `StatRow`. The new sections follow the same pattern: static mock data, grid layout, skeleton alongside each variant.

`new Date(Date.now() + N * 86400 * 1000)` is safe in an RSC — styleguide is not cached.

- [Source: app/styleguide/page.tsx line 1-11]

### FighterAvatarSize constraint

`FighterAvatar` only accepts sizes `40 | 48 | 56` (from `FighterAvatar.tsx` line 14). FightCard uses size `40` (compact). EventCard does not use FighterAvatar.

- [Source: app/components/atomic/FighterAvatar.tsx:14]

### Testing patterns from existing codebase

- Framework: `vitest` + `@testing-library/react` + `vitest-axe`
- Co-located test files: `ComponentName.test.tsx` next to `ComponentName.tsx`
- axe tests: always render with full props (name, record, link), then `expect(await axe(container)).toHaveNoViolations()`
- No mocking needed for pure Server Components — render directly
- Pattern from `FighterCard.test.tsx` lines 49-59 for axe test structure
- [Source: app/components/composite/FighterCard.test.tsx]

### Visual design tokens in use

- `bg-surface` / `bg-surface-2` — card background / elevated / skeleton
- `text-text` / `text-text-muted` — primary / secondary text
- `text-brand-gold` / `border-brand-gold` / `ring-brand-gold` — "this-week" accent
- `font-display` + `text-h3` — EventCard event name (serif, 22px/28px)
- `font-mono` + `text-[11px] tracking-[0.1em] uppercase` — kicker/mono labels (consistent with FighterCard)
- `text-body-sm` — secondary text (14px)
- `animate-pulse` + `rounded` — skeleton shimmer (matches FighterCard skeleton)
- `opacity-75` — past state muting
- `ring-1 ring-brand-gold` — this-week state on FightCard (ring avoids colliding with border-based layout)
- [Source: FighterCard.tsx, FighterAvatar.tsx, tailwind design token usage]

### AGENTS.md requirement

Before writing any component code, read:
`node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`

This is a Next.js version with breaking changes from training data. The docs confirm that Server Components are the default, and `"use client"` must only be added for interactivity. EventCard and FightCard are purely presentational — no client directive needed.

### Previous story learnings (relevant to Epic 2)

From Story 1.5 (FighterCard), 1.10 (FighterPageTemplate), 1.11 (FilterChips):
- **Pure Server Components** for presentational UI — no `"use client"` unless calling hooks
- **Skeleton components** must use `aria-hidden="true"` to hide from screen readers
- **`cn` helper** is the standard for conditional Tailwind
- **Link wrapping** an entire card creates a single tap-target — but breaks if inner links exist (avoid nested anchors)
- **axe a11y gate** must pass on all component variants before marking tasks done
- **`FighterAvatarSize`** is a union type `40 | 48 | 56` — do not pass arbitrary pixel values

From Story 1.15 (Sentry/CI):
- `npm run typecheck` must pass — ensure all TypeScript types are correct before marking tasks done

### Project Structure Notes

Files created in this story:
```
app/
  components/
    atomic/
      PredictionBar.tsx          ← NEW stub (Epic 4 fills internals)
      PredictionBar.test.tsx     ← NEW
    composite/
      EventCard.tsx              ← NEW
      EventCard.test.tsx         ← NEW
      FightCard.tsx              ← NEW
      FightCard.test.tsx         ← NEW
  styleguide/
    page.tsx                     ← UPDATE (add EventCard + FightCard sections)
```

### References

- [Source: epics.md#Story-2.1] — AC definitions
- [Source: ux-design-specification/component-strategy.md#EventCard] — EventCard anatomy
- [Source: ux-design-specification/component-strategy.md#FightCard] — FightCard anatomy
- [Source: ux-design-specification/component-strategy.md#PredictionBar] — PredictionBar stub interface
- [Source: architecture/implementation-patterns-consistency-rules.md] — naming, structure, enforcement rules
- [Source: app/components/composite/FighterCard.tsx] — component pattern reference
- [Source: app/components/atomic/FighterAvatar.tsx] — FighterAvatarSize constraint
- [Source: app/lib/db/schema.ts] — Event, Fight, Fighter table shapes
- [Source: app/lib/db/types.ts] — Inferred TypeScript types
- [Source: packages/ingest/ingest/parsers/ufcstats.py:158] — boutOrder convention (highest = main event)
- [Source: packages/ingest/tests/test_parsers.py:56-57] — boutOrder test confirming convention

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

- ESLint `react-hooks/purity` flagged `Date.now()` inside JSX in `app/styleguide/page.tsx`. Fix: moved showcase dates to module scope as `const SHOWCASE_*` constants using `new Date()` arithmetic, avoiding the impure-function rule entirely.

### Completion Notes List

- `PredictionBar` created as a stub atomic component with the full Epic 4 interface pre-defined (`probability`, `variant`, `className`). Internals are a plain `bg-surface-2` track — Epic 4 will replace without touching `FightCard`.
- `EventCard`: only the event name is a `<Link>`; the `<article>` wrapper is not interactive. State (upcoming / this-week / past) drives border colour and `opacity-75`. `fightCount` badge is top-right mono kicker.
- `FightCard`: no outer card-level link — fighter name links are the only tap-targets, avoiding nested `<a>` HTML violation. State drives `ring-1 ring-brand-gold` (this-week) and `opacity-75` (past/cancelled/completed).
- All 6 files created/updated; 28 new tests added (217 total, 0 failures). Lint clean, typecheck clean.

### File List

- `app/components/atomic/PredictionBar.tsx` (NEW)
- `app/components/atomic/PredictionBar.test.tsx` (NEW)
- `app/components/composite/EventCard.tsx` (NEW)
- `app/components/composite/EventCard.test.tsx` (NEW)
- `app/components/composite/FightCard.tsx` (NEW)
- `app/components/composite/FightCard.test.tsx` (NEW)
- `app/styleguide/page.tsx` (MODIFIED — added EventCard + FightCard showcase sections)

## Change Log

| Date | Change |
|------|--------|
| 2026-07-02 | Story implemented: PredictionBar stub, EventCard, FightCard, all tests, styleguide sections. 217/217 tests pass, lint clean, typecheck clean. |
