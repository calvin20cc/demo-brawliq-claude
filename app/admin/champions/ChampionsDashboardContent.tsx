import { ClearChampionButton } from "@/app/components/composite/ClearChampionButton";
import { SetChampionForm } from "@/app/components/composite/SetChampionForm";
import { requireAdmin } from "@/app/lib/auth/admin";
import { getChampionsDashboard } from "@/app/lib/db/queries/champions";

// The per-request part of /admin/champions (Story 7.5, Task 8). Re-checks admin status itself —
// a layout does not re-run on client-side navigation. Page-level gate only: the mutating Server
// Actions behind each row's forms (setDivisionChampion/clearDivisionChampion) each call the
// stricter requireAdminAction() themselves, independent of this render (same posture as
// AdminCacheContent).
export async function ChampionsDashboardContent() {
  await requireAdmin();

  const result = await getChampionsDashboard();

  if (!result.ok) {
    return (
      <p role="alert" className="bg-surface text-danger rounded p-4 text-sm">
        Couldn&apos;t load the champions dashboard. The database may be unreachable — try again in a
        moment.
      </p>
    );
  }

  if (result.leagues.length === 0) {
    return <p className="text-text-muted text-sm">No rated divisions yet.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      {result.leagues.map((group) => (
        <section
          key={group.leagueSlug}
          aria-labelledby={`league-${group.leagueSlug}-heading`}
          className="flex flex-col gap-3"
        >
          <h2 id={`league-${group.leagueSlug}-heading`} className="font-display text-h3 text-text">
            {group.leagueName}
          </h2>
          <div className="flex flex-col gap-3">
            {group.divisions.map((division) => {
              const headingId = `champion-${group.leagueSlug}-${division.weightClass.replace(/[^a-z0-9_-]/gi, "-")}-heading`;
              return (
                <section
                  key={division.weightClass}
                  aria-labelledby={headingId}
                  className="bg-surface flex flex-col gap-3 rounded p-4"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 id={headingId} className="font-display text-body text-text font-semibold">
                      {division.weightClass}
                    </h3>
                    <span className="text-text-muted text-sm">
                      {division.champion ? (
                        <>
                          Champion:{" "}
                          <span className="text-text font-medium">
                            {division.champion.fullName}
                          </span>{" "}
                          <code className="font-mono text-xs">({division.champion.slug})</code>
                        </>
                      ) : (
                        "Vacant"
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-end gap-4">
                    <SetChampionForm league={group.leagueSlug} weightClass={division.weightClass} />
                    {division.champion ? (
                      <ClearChampionButton
                        league={group.leagueSlug}
                        weightClass={division.weightClass}
                      />
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
