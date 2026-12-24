import { useAppControls } from '../../lib/appControls.js';
import { navVisible, navLabel } from '../../lib/navigationControls.js';
export default function MobileV2Switcher({ view, examsEnabled, onNavigate }) {
  const { payload } = useAppControls();
  let label;
  let items;

  if (view === "today" || view === "tomorrow") {
    label = "Choose day";
    items = [["today", "Today"], ["tomorrow", "Tomorrow"]];
  } else if (view === "week" || view === "fullSchedule") {
    label = "Schedule view";
    items = [["week", "Week"], ["fullSchedule", "Full timetable"]];
  } else if (view === "assignments" || view === "exams") {
    if (!examsEnabled) return null;
    label = "Task type";
    items = [["assignments", "Assignments"], ["exams", "Exams"]];
  } else {
    return null;
  }

  items = items.filter(([id]) => navVisible(id, payload.navigation));
  const active = items.findIndex(([id]) => id === view);

  return (
    <div className="mobile-v2-switcher" role="tablist" aria-label={label} data-active={active} data-count={items.length}>
      {items.map(([id, text]) => (
        <button
          type="button"
          key={id}
          role="tab"
          aria-selected={view === id}
          className={view === id ? "is-active" : ""}
          onClick={() => onNavigate(id)}
        >
          {navLabel(id, text, payload.navigation)}
        </button>
      ))}
    </div>
  );
}
