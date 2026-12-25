import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { subscriptionHasMove } from "../lib/calendarSubscribe.js";
import { fmtTime12 } from "../lib/datetime.js";
import "../styles/provisional.css";

const shortDate = (iso) => {
  const [Y, M, D] = iso.split("-").map(Number);
  return new Date(Y, M - 1, D).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
};
const when = (c) => `${shortDate(c.date)}, ${fmtTime12(c.start).replace(/^0/, "")}`;
const label = (code, session) => `${code}-${session}`;

// Timetable clashes the admin resolved by listing this student against a
// session ("CLASHING (3,57,…)" in the sheet): they attend the clashing course
// as scheduled and take this session with the other section. Each suggestion
// moves one session in the student's own timetable (lib/sessionMoves.js);
// "Ignore" hides it. When the sheet drops a clash they already moved for, they
// choose between going back and staying. Moved sessions stay listed with an undo while upcoming.
export default function ClashMoveNotice({ suggestions, moved = [], unlisted = [], onMove, onDismiss, onUndo, onKeep, onOpenCalendar }) {
  const [busy, setBusy] = useState(false);
  if (!suggestions.length && !moved.length && !unlisted.length) return null;

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };
  // A calendar link is fixed when it is made, so older subscriptions miss new moves.
  const calendarBehind = moved.some((m) => !subscriptionHasMove(m));
  const movable = suggestions.filter((s) => s.target);

  return (
    <section className="ps-note cm-note" role="status" aria-busy={busy || undefined}>
      <div className="ps-note-ico"><ArrowRightLeft size={18} /></div>
      <div className="ps-note-body">
        {unlisted.length > 0 && (
          <>
            <div className="ps-note-title">
              {unlisted.length === 1 ? "A class you moved no longer clashes" : `${unlisted.length} classes you moved no longer clash`}
            </div>
            <p className="ps-note-sub">
              The timetable sheet has stopped listing your roll number for {unlisted.length === 1 ? "this session" : "these sessions"}.
              Go back to your own section unless you were told otherwise.
            </p>
            <ul className="cm-list">
              {unlisted.map((m) => (
                <li key={m.key} className="cm-item">
                  <div className="cm-item-text">
                    <strong>{label(m.code, m.session)}</strong>
                    <span> now with Sec {m.to} · {when(m.target)}</span>
                    <span className="cm-item-to">Your Sec {m.from}: {when(m.own)}{m.own.room ? ` · ${m.own.room}` : ""}</span>
                  </div>
                  <div className="cm-item-actions">
                    <button type="button" className="cm-btn cm-btn-primary" disabled={busy} onClick={() => run(() => onUndo(m))}>
                      Back to Sec {m.from}
                    </button>
                    <button type="button" className="cm-btn" disabled={busy} onClick={() => run(() => onKeep(m))}>
                      Stay in Sec {m.to}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {suggestions.length > 0 && (
          <>
            <div className="ps-note-title" style={unlisted.length ? { marginTop: 8 } : undefined}>
              {suggestions.length === 1
                ? "A class of yours clashes. Attend it with the other section"
                : `${suggestions.length} of your sessions clash. Attend them with the other section`}
            </div>
            <p className="ps-note-sub">
              Your roll number is listed against these sessions in the timetable sheet. Per the
              Academic Committee, attend the clashing course as scheduled and take this session
              with the other section.
            </p>
            <ul className="cm-list">
              {suggestions.map((s) => (
                <li key={s.key} className="cm-item">
                  <div className="cm-item-text">
                    <strong>{label(s.code, s.session)}</strong>
                    <span>
                      {" "}Sec {s.from} · {when(s.flagged)}
                      {s.clashesWith.length > 0 && <> · clashes with {s.clashesWith.map((c) => label(c.code, (c.session || "").match(/^\d+/)?.[0] || "")).join(", ")}</>}
                    </span>
                    <span className="cm-item-to">
                      {s.target
                        ? <>Attend with Sec {s.to}: {when(s.target)}{s.target.room ? ` · ${s.target.room}` : ""}</>
                        : <>Section {s.to} has no matching session yet. Check with your CR.</>}
                    </span>
                  </div>
                  <div className="cm-item-actions">
                    {s.target && (
                      <button type="button" className="cm-btn cm-btn-primary" disabled={busy}
                        onClick={() => run(() => onMove([s]))}>
                        Move to Sec {s.to}
                      </button>
                    )}
                    <button type="button" className="cm-btn" disabled={busy}
                      onClick={() => run(() => onDismiss(s))}>
                      Ignore
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {movable.length > 1 && (
              <button type="button" className="cm-btn cm-btn-primary cm-all" disabled={busy}
                onClick={() => run(() => onMove(movable))}>
                Move all {movable.length}
              </button>
            )}
          </>
        )}
        {moved.length > 0 && (
          <>
            <div className="ps-note-title" style={suggestions.length || unlisted.length ? { marginTop: 8 } : undefined}>
              {moved.length === 1 ? "Moved to the other section" : `${moved.length} sessions moved to the other section`}
            </div>
            <ul className="cm-list">
              {moved.map((m) => (
                <li key={m.key} className="cm-item cm-item-moved">
                  <div className="cm-item-text">
                    <strong>{label(m.code, m.session)}</strong>
                    <span> with Sec {m.to}{m.cls ? ` · ${when(m.cls)}` : ""}</span>
                  </div>
                  <div className="cm-item-actions">
                    <button type="button" className="cm-btn" disabled={busy} onClick={() => run(() => onUndo(m))}>Undo</button>
                  </div>
                </li>
              ))}
            </ul>
            {calendarBehind && (
              <p className="ps-note-sub">
                Using TermFlow in your phone or laptop calendar? Subscribe again so it shows
                {moved.length === 1 ? " this move" : " these moves"}, then remove the old TermFlow calendar.
                {onOpenCalendar && <> <button type="button" className="cm-link" onClick={() => onOpenCalendar()}>Open calendar options</button></>}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
