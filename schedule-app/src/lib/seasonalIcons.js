import { istDate } from "../../supabase/functions/_shared/diwali.js";

export function christmasIconsActive(now = new Date()) {
  return istDate(now).slice(5) >= "12-20";
}

export const logoPath = christmas => christmas ? "/termflow-christmas.svg" : "/termflow-icon.svg";

const seasonalLinks = {
  'link[rel="manifest"]': "/christmas.webmanifest",
  'link[rel="apple-touch-icon"]': "/christmas-apple.png",
  'link[rel="icon"][type="image/svg+xml"]': logoPath(true),
  'link[rel="icon"][sizes="32x32"]': "/christmas-favicon.png",
  'link[rel="icon"][sizes="192x192"]': "/christmas-192.png",
};

export function watchSeasonalIcons() {
  const links = Object.entries(seasonalLinks).map(([selector, seasonal]) => {
    const link = document.querySelector(selector);
    return { link, classic: link?.getAttribute("href"), seasonal };
  });
  let timer;
  let previous;
  function refresh() {
    const now = new Date();
    const active = christmasIconsActive(now);
    if (active !== previous) {
      for (const { link, classic, seasonal } of links) {
        const href = active ? seasonal : classic;
        if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
      }
      previous = active;
      window.dispatchEvent(new Event("termflow:icon-season"));
    }
    // Schedule just one wake-up at the next midnight in India.
    clearTimeout(timer);
    const midnight = Date.parse(istDate(now) + "T00:00:00+05:30");
    timer = setTimeout(refresh, midnight + 86400000 - now.getTime());
  }
  refresh();
  document.addEventListener("visibilitychange", refresh);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    for (const { link, classic } of links) if (link) link.setAttribute("href", classic);
  };
}
