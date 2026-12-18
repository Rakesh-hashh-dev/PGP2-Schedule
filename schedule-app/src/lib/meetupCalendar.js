import { escapeICSText, shareOrDownloadICS } from "./calendarExport.js";
const stamp = value => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
// One immutable UID per occurrence; edited times keep that UID and increment SEQUENCE.
export function buildMeetupICS(meetup) {
  return buildPlanICS(meetup, "meetup", true);
}

function buildPlanICS(meetup, source, defaultDuration) {
  if (!meetup?.id || !Number.isFinite(new Date(meetup.starts_at).getTime())) throw new Error("This plan has no valid start time.");
  const end = meetup.ends_at || (defaultDuration ? new Date(new Date(meetup.starts_at).getTime() + 3600000).toISOString() : null);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TermFlow//Social Plans//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${source}-${String(meetup.id).replace(/[^a-zA-Z0-9-]/g, "")}@termflow.app`, `SEQUENCE:${Number.isInteger(meetup.version) ? meetup.version : 1}`,
    `DTSTAMP:${stamp(meetup.updated_at || meetup.created_at || meetup.starts_at)}`, `DTSTART:${stamp(meetup.starts_at)}`, ...(end ? [`DTEND:${stamp(end)}`] : []),
    `SUMMARY:${escapeICSText(meetup.title || "Social plan")}`, `LOCATION:${escapeICSText(meetup.place || "")}`,
    `STATUS:${meetup.cancelled ? "CANCELLED" : "CONFIRMED"}`, "DESCRIPTION:Exported from TermFlow. Review the plan in TermFlow for updates.", "END:VEVENT", "END:VCALENDAR"];
  // Fold on UTF-8 byte count without splitting surrogate pairs (RFC 5545).
  return lines.map(line => { let result = ""; let width = 0; for (const char of line) { const bytes = new TextEncoder().encode(char).length; if (width + bytes > 75) { result += "\r\n "; width = 1; } result += char; width += bytes; } return result; }).join("\r\n") + "\r\n";
}
export const exportMeetupCalendar = meetup => shareOrDownloadICS(buildMeetupICS(meetup), "termflow-plan.ics", meetup.title || "Social plan");

export const travelTitle = trip => `${trip.origin} → ${trip.destination}`;

export function buildTravelICS(trip) {
  return buildPlanICS({
    id: trip.id,
    starts_at: `${trip.journey_date}T${trip.depart_time.slice(0, 5)}:00+05:30`,
    title: travelTitle(trip),
    place: trip.origin,
    created_at: trip.created_at,
  }, "travel", false);
}

export const exportTravelCalendar = async trip => shareOrDownloadICS(buildTravelICS(trip), "termflow-travel.ics", travelTitle(trip));
