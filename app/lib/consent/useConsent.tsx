"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { ConsentChoices } from "./consent";
import {
  UNKNOWN_SNAPSHOT,
  getConsentSnapshot,
  setConsent,
  subscribe,
  type ConsentSnapshot,
} from "./store";

export { getConsent, hasConsent } from "./store";

// UI state shared by the footer's "Manage cookies" button and the sheet: whether the sheet was
// explicitly reopened, and which element opened it (focus returns there on close).
interface ConsentUi {
  preferencesOpen: boolean;
  /** Pass the clicked element: Safari doesn't focus buttons on click, so activeElement can be body. */
  openPreferences: (opener?: HTMLElement | null) => void;
  closePreferences: () => void;
}

const ConsentUiContext = createContext<ConsentUi | null>(null);

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const openRef = useRef(false);

  const openPreferences = useCallback((opener?: HTMLElement | null) => {
    // Never overwrite the opener while the sheet is already open (a second activation would
    // otherwise record an element inside the sheet, which is unmounted on close).
    if (!openRef.current) {
      const active = typeof document === "undefined" ? null : document.activeElement;
      openerRef.current = opener ?? (active instanceof HTMLElement ? active : null);
    }
    openRef.current = true;
    setPreferencesOpen(true);
  }, []);

  const closePreferences = useCallback(() => {
    const wasReopened = openRef.current;
    openRef.current = false;
    setPreferencesOpen(false);
    const opener = openerRef.current;
    openerRef.current = null;
    // Only a user-opened sheet restores focus (the first-visit sheet never took it). If the opener
    // is gone, fall back to the footer button rather than dropping focus to <body>.
    if (!wasReopened) return;
    const target = opener?.isConnected
      ? opener
      : document.querySelector<HTMLElement>("[data-manage-cookies]");
    target?.focus();
  }, []);

  const value = useMemo(
    () => ({ preferencesOpen, openPreferences, closePreferences }),
    [preferencesOpen, openPreferences, closePreferences]
  );
  return <ConsentUiContext.Provider value={value}>{children}</ConsentUiContext.Provider>;
}

export interface UseConsent {
  status: ConsentSnapshot["status"];
  analytics: boolean;
  marketing: boolean;
  preferencesOpen: boolean;
  /** Persist a decision and close the sheet. */
  accept: (choices: ConsentChoices) => void;
  openPreferences: (opener?: HTMLElement | null) => void;
  closePreferences: () => void;
}

export function useConsent(): UseConsent {
  const ui = useContext(ConsentUiContext);
  if (!ui) throw new Error("useConsent must be used inside <ConsentProvider>");

  const snapshot = useSyncExternalStore(subscribe, getConsentSnapshot, () => UNKNOWN_SNAPSHOT);
  const { closePreferences } = ui;

  const accept = useCallback(
    (choices: ConsentChoices) => {
      setConsent(choices);
      closePreferences();
    },
    [closePreferences]
  );

  return {
    status: snapshot.status,
    analytics: snapshot.status === "decided" && snapshot.analytics,
    marketing: snapshot.status === "decided" && snapshot.marketing,
    preferencesOpen: ui.preferencesOpen,
    accept,
    openPreferences: ui.openPreferences,
    closePreferences,
  };
}
