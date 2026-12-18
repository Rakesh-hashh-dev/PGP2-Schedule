// Shared by RootErrorBoundary and ViewErrorBoundary.
export function isChunkLoadError(error) {
  const msg = error?.message || String(error || "");
  return msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Unable to preload CSS") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("error loading dynamically imported module") ||
    msg.includes("Loading chunk") ||
    error?.name === "ChunkLoadError";
}

export function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}
