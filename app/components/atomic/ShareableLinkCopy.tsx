"use client";

import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/app/components/atomic/Button";

export interface ShareableLinkCopyProps {
  /** Full or relative URL to copy to clipboard. */
  url: string;
  /** Button label shown in the idle state. Defaults to "Share". */
  label?: string;
}

type CopyState = "idle" | "copying" | "copied" | "error";

export function ShareableLinkCopy({ url, label = "Share" }: ShareableLinkCopyProps) {
  const [state, setState] = useState<CopyState>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    if (state !== "idle") return;
    setState("copying");
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      toast("Comparison copied");
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("error");
    }
  }

  if (state === "error") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-xs text-text-muted">Copy this link:</p>
        <input
          type="text"
          readOnly
          value={url}
          aria-label="Shareable comparison URL"
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={() => {}}
          className="w-64 rounded border border-border bg-surface px-2 py-1.5 text-xs text-text focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setState("idle")}
          className="text-xs text-text-muted underline text-left"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <Button
      variant="secondary"
      isLoading={state === "copying"}
      onClick={handleCopy}
      aria-label={state === "copied" ? "Link copied" : undefined}
    >
      {state === "copied" ? (
        <>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="2,7 6,11 12,3" />
          </svg>
          Copied
        </>
      ) : (
        <>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5.5 8.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5L6 3" />
            <path d="M8.5 5.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5L8 11" />
          </svg>
          {label}
        </>
      )}
    </Button>
  );
}
