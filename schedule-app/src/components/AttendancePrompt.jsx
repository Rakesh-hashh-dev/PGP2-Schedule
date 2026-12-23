import { createPortal } from "react-dom";
import { Check, ExternalLink, Lock, X } from "lucide-react";
import { dialogProps, useDialog } from "../hooks/useDialog.js";
import { fmtTime12, toMin, ymd } from "../lib/datetime.js";
import "../styles/attendance-prompt.css";

const dayLabel = (iso, today) => iso === today ? "Today"
  : new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

/** Present / Absent for the one class a calendar event linked to. */
export default function AttendancePrompt({ cls, name, status, now, registroUrl, onMark, onClose, onOpenAttendance }) {
  const ref = useDialog(true, onClose);
  const today = ymd(now);
  const started = !!cls && (cls.date < today || (cls.date === today && toMin(cls.start) <= now.getHours() * 60 + now.getMinutes()));
  return createPortal(
    <div className="atp-backdrop" onClick={onClose}>
      <div className="atp" ref={ref} {...dialogProps(null, { labelledBy: "atp-title" })} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="atp-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        {cls ? (
          <>
            <p className="atp-when">{dayLabel(cls.date, today)}, {fmtTime12(cls.start)}{cls.end ? ` – ${fmtTime12(cls.end)}` : ""}{cls.room ? ` · ${cls.room}` : ""}</p>
            <h2 id="atp-title">{started ? `Did you attend ${cls.code}?` : `Attendance for ${cls.code}`}</h2>
            <p className="atp-name">{name || cls.name}{cls.movedFrom ? ` · with Section ${cls.movedFrom}` : ""}</p>
            <div className="atp-actions">
              {[["present", "Present", Check], ["absent", "Absent", X]].map(([value, label, Icon]) => (
                <button key={value} type="button" className={`atp-btn is-${value}`} aria-pressed={status === value}
                  disabled={!started} onClick={() => onMark(cls, value)}>
                  <Icon size={18} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            {!started && <p className="atp-note"><Lock size={13} aria-hidden="true" /> You can mark this once the class starts.</p>}
            {started && status && <p className="atp-note">Marked {status}. Tap the other one to change it.</p>}
          </>
        ) : (
          <>
            <h2 id="atp-title">This class isn't on your timetable now</h2>
            <p className="atp-name">It may have been cancelled or moved since your calendar last updated.</p>
          </>
        )}
        <div className="atp-links">
          <button type="button" onClick={onOpenAttendance}>All my attendance</button>
          {registroUrl && <a href={registroUrl} target="_blank" rel="noreferrer">Official record <ExternalLink size={13} aria-hidden="true" /></a>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
