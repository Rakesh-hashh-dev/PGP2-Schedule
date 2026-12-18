
import { ArrowRight, Layers } from 'lucide-react';
import { useAppControls } from '../lib/appControls.js';
import { bidflowCatalogNotice } from '../lib/bidflowPlan.js';
import '../styles/bidflow.css';

export default function BidFlowEntry({ onOpen, buttonRef, showBeforePublish = false, awaitingAllocation = false }) {
  const controls = useAppControls();
  const config = controls.payload.bidflow;
  if (!awaitingAllocation && !config.enabled && (!showBeforePublish || config.updatedAt)) return null;
  const catalogNotice = bidflowCatalogNotice(controls);
  return (
    <section className="bidflow-entry" data-availability={catalogNotice ? "waiting" : "ready"} data-allocation-pending={awaitingAllocation || undefined} aria-label="BidFlow elective planner">
      <div className="bf-brand"><Layers size={19} aria-hidden="true" /></div>
      <div className="bf-entry-copy">
        <h2>{awaitingAllocation ? 'Plan your electives with BidFlow' : 'BidFlow elective planner'}</h2>
        <p>{awaitingAllocation ? 'Your PGP1 timetable and course allocation are awaiting publication.' : catalogNotice || config.cohort + ' · Browse electives, track credits and compare plans'}</p>
      </div>
      <button type="button" className="bf-primary" ref={buttonRef} onClick={onOpen}>{awaitingAllocation ? 'Go to BidFlow' : 'Open BidFlow'} <ArrowRight size={16} aria-hidden="true" /></button>
    </section>
  );
}
