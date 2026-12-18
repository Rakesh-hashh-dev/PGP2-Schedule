import { useCallback, useEffect, useRef, useState } from "react";
import { LAST_USER_KEY } from "../lib/appStorage.js";
import { supabase } from "../lib/supabase.js";
import {
  STORAGE_KEY, editPlacement, enablePlacementBackup, placementSyncBatch,
  readPlacementStore, reconcilePlacementBackup, resolvePlacementConflict,
} from "../lib/placements.js";

function currentAccount(userId) {
  try {
    const previous = localStorage.getItem(LAST_USER_KEY);
    return !previous || previous === userId;
  } catch {
    return true;
  }
}

export function usePlacementBackup(userId) {
  const [store, setStore] = useState(() => readPlacementStore(globalThis.localStorage, userId || null));
  const [status, setStatus] = useState("idle");
  const [storageError, setStorageError] = useState(false);
  const latest = useRef(store);
  const storageFailed = useRef(false);
  const inFlight = useRef(null);

  const commit = useCallback(async transition => {
    const write = () => {
      if (!currentAccount(userId)) return null;
      const previous = storageFailed.current ? latest.current : readPlacementStore(globalThis.localStorage, userId || null);
      const next = transition(previous);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        storageFailed.current = false;
      } catch {
        storageFailed.current = true;
      }
      latest.current = next;
      setStorageError(storageFailed.current);
      setStore(next);
      return next;
    };
    return navigator.locks ? navigator.locks.request(STORAGE_KEY, write) : write();
  }, [userId]);

  const sync = useCallback(async () => {
    if (!userId || inFlight.current || !latest.current.enabled || !currentAccount(userId)) return;
    if (!navigator.onLine) { setStatus("offline"); return; }
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus("syncing");
    try {
      const sent = placementSyncBatch(latest.current);
      const { data, error } = await supabase.rpc("sync_placement_backup", { p_changes: sent })
        .abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]));
      if (controller.signal.aborted) return;
      if (error) throw error;
      await commit(current => reconcilePlacementBackup(current, data, sent));
      if (!controller.signal.aborted) setStatus("saved");
    } catch {
      if (!controller.signal.aborted) setStatus(navigator.onLine ? "error" : "offline");
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [commit, userId]);

  useEffect(() => {
    if (!store.enabled) return;
    const refresh = () => { if (!document.hidden) void sync(); };
    const offline = () => setStatus("offline");
    const timer = setInterval(refresh, 60_000);
    const initial = setTimeout(refresh, 0);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      clearTimeout(initial);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
      window.removeEventListener("focus", refresh);
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [store.enabled, sync]);

  useEffect(() => {
    if (!store.enabled || status === "error" || status === "offline" || !placementSyncBatch(store).length) return;
    const timer = setTimeout(() => void sync(), 400);
    return () => clearTimeout(timer);
  }, [status, store, sync]);

  useEffect(() => {
    const read = event => {
      if (event.key !== STORAGE_KEY || !currentAccount(userId) || storageFailed.current) return;
      const next = readPlacementStore(globalThis.localStorage, userId || null);
      latest.current = next;
      setStore(next);
    };
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, [userId]);

  return {
    store, status, storageError,
    enable: () => commit(current => enablePlacementBackup(current, userId, () => crypto.randomUUID())),
    update: (id, item, expectedVersion) => commit(current => {
      const next = typeof item === "function" ? item(current.items.find(application => application.id === id)) : item;
      return next === undefined ? current : editPlacement(current, id, next, current.enabled ? crypto.randomUUID() : null, expectedVersion);
    }),
    resolve: (id, keepLocal) => commit(current => resolvePlacementConflict(current, id, keepLocal, crypto.randomUUID())),
    retry: sync,
  };
}
