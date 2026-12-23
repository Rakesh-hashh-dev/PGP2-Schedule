import { addCredits, creditStatus, formatCredits, termDisplayLabel, termKey } from '../lib/bidflowPlan.js';

/** Primary credits per term. A ring closes at the term's minimum, since that is
    the point a student is trying to reach; going past the maximum is spelt out. */
export default function BidFlowTermRings({ termSummary }) {
  if (!termSummary.length) return null;
  return <ul className="bf-rings" aria-label="Primary credits by term">
    {termSummary.map(({ term, credits, min, max }) => {
      const { kind } = creditStatus(credits, min, max);
      const target = Number(min) || Number(max) || 1;
      const fill = Math.min(100, Math.max(0, Number(credits) / target * 100));
      return <li key={term} data-term={termKey(term)} data-status={kind}>
        <span className="bf-ring">
          <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
            <circle className="bf-ring-track" cx="24" cy="24" r="20" />
            {fill > 0 && <circle className="bf-ring-fill" cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${fill} 100`} transform="rotate(-90 24 24)" />}
          </svg>
          <strong>{formatCredits(credits)}</strong>
        </span>
        <span className="bf-ring-label"><b>{termDisplayLabel(term)}</b>{' '}
          <small>{kind === 'over' ? `${formatCredits(addCredits(credits, -max))} cr over` : `of ${min === max ? min : `${min}–${max}`} cr`}</small></span>
      </li>;
    })}
  </ul>;
}
