"use client";

import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import type { SuggestionResult } from "@/app/api/search/suggestions/route";
import { Button } from "@/app/components/atomic/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CompareWithPickerProps {
  league: string;
  fighterSlug: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function CompareWithPicker({ league, fighterSlug }: CompareWithPickerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SuggestionResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  function handleClose() {
    setOpen(false);
    setQuery("");
    setResults([]);
    setIsLoading(false);
  }

  // Debounced fetch — only fighters, current fighter excluded
  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ q: query, league });
        const res = await fetch(`/api/search/suggestions?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) {
            const fighters = ((data?.results ?? []) as SuggestionResult[]).filter(
              (r) => r.type === "fighter" && !r.href.endsWith(`/fighter/${fighterSlug}`)
            );
            setResults(fighters);
          }
        } else {
          setResults([]);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") setResults([]);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
      setIsLoading(false);
    };
  }, [query, league, fighterSlug]);

  const displayedResults = query.trim().length >= 2 ? results : [];

  function handleSelect(result: SuggestionResult) {
    const selectedSlug = result.href.split("/").pop() ?? "";
    if (!selectedSlug) return;
    const [slugA, slugB] = [fighterSlug, selectedSlug].sort();
    router.push(`/compare/${league}/${slugA}/${slugB}`);
    handleClose();
  }

  const itemClass =
    "flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2";

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Compare with…
      </Button>

      <Command.Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) handleClose();
        }}
        label="Pick a fighter to compare"
        shouldFilter={false}
        loop
        overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        contentClassName="fixed left-1/2 top-[20vh] z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl focus:outline-none"
      >
        <Command.Input
          autoFocus
          placeholder="Search fighters…"
          value={query}
          onValueChange={setQuery}
          className="w-full border-b border-border bg-transparent px-4 py-3 text-body text-text outline-none placeholder:text-text-muted"
          aria-label="Search for a fighter to compare"
        />
        <Command.List className="max-h-80 overflow-y-auto">
          {isLoading && query.trim().length >= 2 && (
            <Command.Loading>
              <div className="px-4 py-6 text-center text-body-sm text-text-muted">Searching…</div>
            </Command.Loading>
          )}

          {displayedResults.length > 0 && (
            <Command.Group>
              {displayedResults.map((r) => (
                <Command.Item
                  key={r.href}
                  value={r.href}
                  onSelect={() => handleSelect(r)}
                  className={itemClass}
                >
                  <span className="flex-1">{r.label}</span>
                  {r.sublabel && (
                    <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {!isLoading && query.trim().length >= 2 && displayedResults.length === 0 && (
            <div className="px-4 py-6 text-center text-body-sm text-text-muted">
              No fighters found.
            </div>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}
