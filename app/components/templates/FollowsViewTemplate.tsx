import Link from "next/link";
import type { ReactNode } from "react";

import { FollowButton } from "@/app/components/atomic/FollowButton";
import type { FollowsList } from "@/app/lib/db/queries/follows-list";

// FollowsViewTemplate (Story 5.6) — the minimal "Follows" tab destination: everything the signed-in
// user follows, grouped by type, each row with the existing FollowButton so it can be unfollowed.
// Presentational; empty groups are omitted (the zero-follows case is the shared HomeEmptyState,
// rendered by the page). Orphan follows are only mentioned, never listed.

const NEXT_PATH = "/follows";

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-display text-h3 text-text">
        {title}
      </h2>
      <ul role="list" className="flex flex-col gap-2">
        {children}
      </ul>
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <li className="bg-surface border-border flex min-h-[44px] items-center justify-between gap-3 rounded border px-4 py-2">
      {children}
    </li>
  );
}

const linkClass = "text-text hover:text-brand-gold min-w-0 truncate text-body transition-colors";

// Follows whose target was deleted are only counted (they still count toward the per-user cap).
export function OrphanNotice({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="text-text-muted text-body-sm">
      {count === 1
        ? "1 follow points to something that no longer exists."
        : `${count} follows point to things that no longer exist.`}
    </p>
  );
}

export function FollowsViewTemplate({ list }: { list: FollowsList }) {
  const { fighters, fights, events, orphanCount } = list;
  return (
    <div className="flex flex-col gap-8">
      {fighters.length > 0 ? (
        <Group id="follows-fighters" title="Fighters">
          {fighters.map((f) => (
            <Row key={f.id}>
              <Link href={`/${f.leagueSlug}/fighter/${f.slug}`} className={linkClass}>
                {f.fullName}
              </Link>
              <FollowButton
                targetType="fighter"
                targetId={f.id}
                name={f.fullName}
                initialFollowing
                isSignedIn
                nextPath={NEXT_PATH}
              />
            </Row>
          ))}
        </Group>
      ) : null}

      {fights.length > 0 ? (
        <Group id="follows-fights" title="Fights">
          {fights.map((f) => {
            const title = `${f.fighterA.name} vs. ${f.fighterB.name}`;
            return (
              <Row key={f.id}>
                <Link
                  href={`/${f.leagueSlug}/fight/${f.eventSlug}/${f.fighterA.slug}-vs-${f.fighterB.slug}`}
                  className={linkClass}
                >
                  {title}
                  <span className="text-text-muted text-body-sm"> · {f.eventName}</span>
                </Link>
                <FollowButton
                  targetType="fight"
                  targetId={f.id}
                  name={title}
                  initialFollowing
                  isSignedIn
                  nextPath={NEXT_PATH}
                />
              </Row>
            );
          })}
        </Group>
      ) : null}

      {events.length > 0 ? (
        <Group id="follows-events" title="Events">
          {events.map((e) => (
            <Row key={e.id}>
              <Link href={`/${e.leagueSlug}/event/${e.slug}`} className={linkClass}>
                {e.name}
              </Link>
              <FollowButton
                targetType="event"
                targetId={e.id}
                name={e.name}
                initialFollowing
                isSignedIn
                nextPath={NEXT_PATH}
              />
            </Row>
          ))}
        </Group>
      ) : null}

      <OrphanNotice count={orphanCount} />
    </div>
  );
}

export function FollowsViewTemplateSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-surface-2 h-12 animate-pulse rounded" />
      ))}
    </div>
  );
}
