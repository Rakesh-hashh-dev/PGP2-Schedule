/** Shape of the page while its code loads, so content doesn't jump in. */
export default function MobileV2Skeleton({ view }) {
  const hero = !["fullSchedule", "notifications"].includes(view);
  return (
    <div className="mobile-v2-skeleton" role="status">
      <span className="sr-only">Opening your page…</span>
      {hero && <div className="is-hero" aria-hidden="true" />}
      {[0, 1, 2, 3].map((row) => <div key={row} className="is-row" aria-hidden="true"><i /><i /></div>)}
    </div>
  );
}
