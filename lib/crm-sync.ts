"use client";

import { useEffect, useRef } from "react";

export type CrmEntityType =
  | "lead"
  | "company"
  | "contact"
  | "opportunity"
  | "competitor"
  | "accreditation"
  | "quotation"
  | "activity"
  | "project"
  | "status"
  | "dashboard"
  | "notification";

export interface CrmSyncMessage {
  entities: CrmEntityType[];
  sourceTabId?: string;
  ts: number;
}

const CHANNEL_NAME = "coldprime_crm_sync_v1";
const STORAGE_KEY = "coldprime_crm_sync_event";

const TAB_ID =
  typeof window !== "undefined" && typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;

const inTabListeners = new Set<(msg: CrmSyncMessage) => void>();

/**
 * Broadcast a CRM record or configuration mutation to every open view in the
 * current browser tab AND across other tabs/windows so stale lists & badges
 * automatically refresh without manual reload.
 */
export function notifyCrmMutation(entities: CrmEntityType | readonly CrmEntityType[]): void {
  if (typeof window === "undefined") return;
  const list = Array.isArray(entities) ? [...entities] : [entities];
  const msg: CrmSyncMessage = {
    entities: list as CrmEntityType[],
    sourceTabId: TAB_ID,
    ts: Date.now(),
  };

  for (const listener of inTabListeners) {
    try {
      listener(msg);
    } catch {
      // ignore subscriber errors
    }
  }

  try {
    if ("BroadcastChannel" in window) {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.postMessage(msg);
      bc.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(msg));
  } catch {
    // ignore storage quota / private mode failures
  }
}

/**
 * Subscribe a page's refresh callback (`onRefresh`) to cross-tab / in-tab
 * mutations matching `entities` as well as window focus/visibility returns.
 */
export function useCrmSync(
  entities: readonly CrmEntityType[],
  onRefresh: () => void | Promise<void>
): void {
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  const entitiesKey = entities.join(",");
  const lastSyncRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    lastSyncRef.current = Date.now();
    const wanted = new Set<CrmEntityType>(entitiesKey.split(",").filter(Boolean) as CrmEntityType[]);

    const triggerDebounced = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        lastSyncRef.current = Date.now();
        void refreshRef.current();
      }, 120);
    };

    const handleMessage = (msg: CrmSyncMessage) => {
      if (!msg || !Array.isArray(msg.entities)) return;
      if (msg.entities.some((e) => wanted.has(e))) {
        triggerDebounced();
      }
    };

    inTabListeners.add(handleMessage);

    let bc: BroadcastChannel | null = null;
    try {
      if ("BroadcastChannel" in window) {
        bc = new BroadcastChannel(CHANNEL_NAME);
        bc.onmessage = (ev: MessageEvent<CrmSyncMessage>) => {
          if (ev.data?.sourceTabId === TAB_ID) return;
          handleMessage(ev.data);
        };
      }
    } catch {
      bc = null;
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== STORAGE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as CrmSyncMessage;
        if (parsed.sourceTabId === TAB_ID) return;
        handleMessage(parsed);
      } catch {
        // ignore invalid payload
      }
    };

    const onFocusOrVisible = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastSyncRef.current > 2500) {
        triggerDebounced();
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      inTabListeners.delete(handleMessage);
      try {
        bc?.close();
      } catch {
        // ignore
      }
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [entitiesKey]);
}
