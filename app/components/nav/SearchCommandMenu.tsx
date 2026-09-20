"use client";

import { Command } from "cmdk";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import type { SuggestionResult } from "@/app/api/search/suggestions/route";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SearchCommandMenuProps {
  /** League context to scope results. If omitted, searches all leagues. */
  league?: string;
  /** Controlled open state — Story 1.13 TopNav will pass this. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SearchCommandMenu({
  league,
  open: openProp,
  onOpenChange,
}: SearchCommandMenuProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SuggestionResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Uncontrolled / controlled dual-mode
  const isControlled = openProp !== undefined;
  const resolvedOpen = isControlled ? openProp : internalOpen;

  function setOpen(next: boolean) {
    // Reset search state on close — called from event handlers, not effect bodies
    if (!next) {
      setQuery("");
      setResults([]);
      setIsLoading(false);
    }
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  }

  // `/` keyboard shortcut — don't steal focus from inputs or contenteditable
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement) &&
        !(document.activeElement as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isControlled, onOpenChange]);

  // Debounced fetch with AbortController cancellation
  useEffect(() => {
    if (query.trim().length < 2) return;

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ q: query });
        if (league) params.set("league", league);
        const res = await fetch(`/api/search/suggestions?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setResults(data.results ?? []);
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
  }, [query, league]);

  // Derive displayed results — avoids showing stale results when query < 2 chars
  const displayedResults = query.trim().length >= 2 ? results : [];

  const fighterItems = displayedResults.filter((r) => r.type === "fighter");
  const fightItems = displayedResults.filter((r) => r.type === "fight");
  const eventItems = displayedResults.filter((r) => r.type === "event");
  const hasResults = displayedResults.length > 0;

  const groupHeadingClass =
    "[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-text-muted";

  const itemClass =
    "flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2";

  function renderItem(r: SuggestionResult) {
    return (
      <Command.Item
        key={r.href}
        value={r.href}
        onSelect={() => {
          router.push(r.href);
          setOpen(false);
        }}
        className={itemClass}
      >
        <span className="flex-1">{r.label}</span>
        {r.sublabel && <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>}
      </Command.Item>
    );
  }

  return (
    <Command.Dialog
      open={resolvedOpen}
      onOpenChange={setOpen}
      label="Search BrawlIQ"
      shouldFilter={false}
      loop
      overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
      contentClassName="fixed left-1/2 top-[20vh] z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl focus:outline-none"
    >
      <Command.Input
        ref={inputRef}
        autoFocus
        placeholder="Search fighters, events, fights…"
        value={query}
        onValueChange={setQuery}
        className="w-full border-b border-border bg-transparent px-4 py-3 text-body text-text outline-none placeholder:text-text-muted"
        aria-label="Search BrawlIQ"
      />
      <Command.List className="max-h-80 overflow-y-auto">
        {isLoading && query.trim().length >= 2 && (
          <Command.Loading>
            <div className="px-4 py-6 text-center text-body-sm text-text-muted">Searching…</div>
          </Command.Loading>
        )}

        {fighterItems.length > 0 && (
          <Command.Group heading="Fighters" className={groupHeadingClass}>
            {fighterItems.map(renderItem)}
          </Command.Group>
        )}

        {fightItems.length > 0 && (
          <Command.Group heading="Fights" className={groupHeadingClass}>
            {fightItems.map(renderItem)}
          </Command.Group>
        )}

        {eventItems.length > 0 && (
          <Command.Group heading="Events" className={groupHeadingClass}>
            {eventItems.map(renderItem)}
          </Command.Group>
        )}

        {/* "View all results" — shown whenever query >= 2 chars */}
        {query.trim().length >= 2 && (
          <Command.Item
            value={`__view-all__${query}`}
            onSelect={() => {
              router.push(`/search?q=${encodeURIComponent(query)}`);
              setOpen(false);
            }}
            className="flex cursor-pointer items-center gap-3 border-t border-border px-4 py-2.5 text-body-sm text-text-muted outline-none data-[selected=true]:bg-surface-2"
          >
            View all results for &ldquo;{query}&rdquo;
          </Command.Item>
        )}

        {!isLoading && query.trim().length >= 2 && !hasResults && (
          <div className="px-4 py-6 text-center text-body-sm text-text-muted">
            No results found.
          </div>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
