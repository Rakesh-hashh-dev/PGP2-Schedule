import { useCallback, useEffect, useState } from "react";
import { loadMobileV2Styles } from "../lib/mobileV2Styles.js";

export const MOBILE_UI_VERSION_KEY = "pgp2.mobile-ui-version";
export const V2_MAX_VIEWPORT_WIDTH = 1366;

export function supportsV2Viewport(width = globalThis.innerWidth) {
  return Number.isFinite(width) && width < V2_MAX_VIEWPORT_WIDTH + 1;
}

export function readMobileUiVersion(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(MOBILE_UI_VERSION_KEY) === "v2" ? "v2" : "v1";
  } catch {
    return "v1";
  }
}

export function useMobileUiVersion() {
  const [mobileUiVersion, setVersionState] = useState(readMobileUiVersion);
  const [supportsV2, setSupportsV2] = useState(() => supportsV2Viewport());

  useEffect(() => {
    const query = globalThis.matchMedia?.(`(width < ${V2_MAX_VIEWPORT_WIDTH + 1}px)`);
    if (!query) return undefined;
    const update = () => setSupportsV2(query.matches);
    update();
    try { query.addEventListener("change", update); } catch { query.addListener?.(update); }
    return () => {
      try { query.removeEventListener("change", update); } catch { query.removeListener?.(update); }
    };
  }, []);

  // v2 chosen but its stylesheet not loaded yet (e.g. the device was wider
  // than the v2 breakpoint at launch and has since rotated/resized).
  useEffect(() => {
    if (mobileUiVersion === "v2" && supportsV2) loadMobileV2Styles().catch(() => {});
  }, [mobileUiVersion, supportsV2]);

  const setMobileUiVersion = useCallback((version) => {
    const next = version === "v2" ? "v2" : "v1";
    try { localStorage.setItem(MOBILE_UI_VERSION_KEY, next); } catch { /* storage unavailable */ }
    // Switch only once the v2 styles are in, so the layout never flashes unstyled.
    if (next === "v2") loadMobileV2Styles().then(() => setVersionState(next), () => setVersionState(next));
    else setVersionState(next);
  }, []);

  return {
    mobileUiVersion,
    setMobileUiVersion,
    supportsV2,
    v2Active: mobileUiVersion === "v2" && supportsV2,
  };
}

