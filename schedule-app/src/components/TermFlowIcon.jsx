import { useSyncExternalStore } from "react";
import { christmasIconsActive, logoPath } from "../lib/seasonalIcons.js";

function subscribe(listener) {
  window.addEventListener("termflow:icon-season", listener);
  return () => window.removeEventListener("termflow:icon-season", listener);
}

export default function TermFlowIcon({ alt = "", ...props }) {
  const christmas = useSyncExternalStore(subscribe, christmasIconsActive, christmasIconsActive);
  return <img {...props} alt={alt} src={logoPath(christmas)} />;
}
