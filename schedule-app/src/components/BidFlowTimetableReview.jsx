import { useId, useState } from 'react';
import { ArrowRight, CalendarClock, ChevronDown } from 'lucide-react';
import { officialCourseCode, termDisplayLabel, termKey } from '../lib/bidflowPlan.js';

export default function BidFlowTimetableReview({ review, onSection, onApply }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  if (!review?.rows.length) return null;
  const count = Object.keys(review.eligible).length;
  const total = review.rows.length;
  const clashCount = review.clashes.length;
  const unavailable = Boolean(review.unavailable);
  return <section className="bf-review-panel bf-review-collapsible" aria-label="Timetable review" data-collapsed={!open || undefined}>
    <h3>
      <button type="button" className="bf-review-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(prev => !prev)}>
        <span className="bf-review-title-group">
          <span>Review timetable picks</span>
          <span className="bf-review-count">{total} {total === 1 ? 'pick' : 'picks'}</span>
          {unavailable
            ? <span className="bf-review-muted-pill">Timetable unavailable</span>
            : count > 0 && <span className="bf-review-ready">{count} ready</span>}
          {clashCount > 0 && <span className="bf-review-warn">{clashCount} {clashCount === 1 ? 'clash' : 'clashes'}</span>}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="bf-review-chevron" />
      </button>
    </h3>
    <div id={bodyId} className="bf-review-body" hidden={!open}>
      {unavailable && <div className="bf-review-banner" role="status">
        <CalendarClock size={15} aria-hidden="true" />
        <span>Timetable is unavailable for this catalog right now. You can still plan and save picks, then add eligible courses once the schedule is published.</span>
      </div>}
      <ul className="bf-review-list">
        {review.rows.map(({ course, note, options, section }) => {
          const code = officialCourseCode(course.code);
          return <li key={course.id}>
            <div className="bf-review-item-info">
              <strong>{course.name}</strong>
              <div className="bf-review-item-meta">
                <span className="bf-review-term" data-term={termKey(course.term)}>{termDisplayLabel(course.term)}</span>
                {code && <span>{code}</span>}
              </div>
            </div>
            {options?.length > 1 ? <label className="bf-review-section-field">
              <span className="bf-review-label">Section</span>
              <select aria-label={'Section for ' + course.name} value={section || ''} onChange={event => onSection(course.code, event.target.value)}>
                <option value="" disabled>Choose section</option>
                {options.map(item => <option key={item}>{item}</option>)}
              </select>
            </label> : section ? <span className="bf-review-status" data-tone="ok">{section === 'Single' ? 'Combined section' : 'Section ' + section}</span>
              : !unavailable && note && <span className="bf-review-status" data-tone="muted">{note}</span>}
          </li>;
        })}
      </ul>
      {clashCount > 0 && <div className="bf-notice">
        <strong>Timetable clashes</strong>
        <ul>{review.clashes.map(clash => <li key={clash}>{clash}</li>)}</ul>
      </div>}
      {review.rows.some(({ course, section }) => section && !review.scheduledCodes.has(course.code)) &&
        <p className="bf-swap-note" data-tone="warn">Class times are unavailable for some eligible choices.</p>}
      {!unavailable && <button type="button" className="bf-primary bf-apply" disabled={!count} onClick={() => onApply(review.eligible)}>
        {count ? 'Add ' + count + ' to setup' : 'Add to setup'} <ArrowRight size={16} aria-hidden="true" />
      </button>}
    </div>
  </section>;
}
