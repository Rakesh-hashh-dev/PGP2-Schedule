export { notificationFocusFromParams, pushSessionFromParams, scheduleAnnouncementFocus, scheduleNotificationSession } from "../../supabase/functions/_shared/notificationRoutes.js";

export function matchingSessionCard(cards, { date, code, start, section, originalStart }) {
  if (!date || !code || !start) return null;
  const eligible = cards.filter(card => !section || [section, "Single", "All", ""].includes(card.dataset.classSection || ""));
  const prefix = date + "-" + code + "-";
  const choosesOne = candidates => {
    const exact = section ? candidates.filter(card => card.dataset.classSection === section) : [];
    const matches = exact.length ? exact : candidates;
    return matches.length === 1 ? matches[0] : null;
  };
  if (originalStart) {
    const original = eligible.filter(({ dataset }) => dataset.classKey.startsWith(prefix) && dataset.classOriginalStart === originalStart);
    if (original.length) return choosesOne(original);
  }
  return choosesOne(eligible.filter(({ dataset }) => dataset.classKey === prefix + start));
}
