import { WrappedArt } from "./WrappedArt.jsx";
import { useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Brain, Share2, Sparkles } from "lucide-react";

function compact(value, suffix = "") {
  if (value == null) return "—";
  return `${Number.isInteger(value) ? value : value.toFixed(1)}${suffix}`;
}

function Delta({ metric }) {
  const improving = metric.delta === 0 || (metric.lowerIsBetter ? metric.delta < 0 : metric.delta > 0);
  const Icon = metric.delta > 0 ? ArrowUpRight : metric.delta < 0 ? ArrowDownRight : ArrowRight;
  return (
    <span className={`wrapped-comparison-delta${metric.delta === 0 ? " is-neutral" : improving ? " is-positive" : " is-negative"}`}>
      <Icon size={13} aria-hidden="true" />
      {metric.delta === 0 ? "No change" : `${metric.delta > 0 ? "+" : ""}${compact(metric.delta, metric.deltaUnit)}`}
    </span>
  );
}

export function WrappedIdentity({ archetype, insights, onShare }) {
  if (!archetype && !insights?.length) return null;
  return (
    <section className="wrapped-identity" aria-label="Your term pattern">
      {archetype && (
        <div className="wrapped-archetype">
          <WrappedArt identity={archetype.id} />
          <div><span>Your term archetype</span><h2>{archetype.title}</h2><p>{archetype.description}</p><button className="wrap-personal" onClick={onShare}><Share2 size={14} /> Share personality</button></div>
        </div>
      )}
      {!!insights?.length && (
        <div className="wrapped-insight-list">
          <div className="wrapped-insight-list-head"><Brain size={17} aria-hidden="true" /><strong>What the pattern says</strong></div>
          {insights.map((insight) => <p key={insight.id}><Sparkles size={13} aria-hidden="true" />{insight.text}</p>)}
        </div>
      )}
    </section>
  );
}

export function WrappedComparison({ comparison, mode, onModeChange }) {
  const [change, setChange] = useState(null);
  if (!comparison) return null;

  function changePeriod(nextMode) {
    if (mode === nextMode) return;
    setChange({ mode: nextMode, from: comparison.metrics });
    onModeChange(nextMode);
  }
  return (
    <section className="wrapped-panel wrapped-comparison">
      <div className="wrapped-panel-head">
        <div><h2>How this term changed</h2><p>{comparison.currentLabel} through {comparison.currentThrough} · {comparison.previousLabel} through {comparison.previousThrough}. Based on your saved courses.</p></div>
        <span className="wrapped-comparison-badge"><BadgeCheck size={14} aria-hidden="true" /> Term over term</span>
      </div>
      {onModeChange && (
        <div className="wrapped-comparison-modes" role="group" aria-label="Comparison period">
          <button type="button" aria-pressed={mode === "aligned"} onClick={() => changePeriod("aligned")}>Same point in each term</button>
          <button type="button" aria-pressed={mode === "full"} onClick={() => changePeriod("full")}>Full previous term</button>
        </div>
      )}
      <div className="wrapped-comparison-grid">
        {comparison.metrics.map((metric) => {
          const previous = change?.from.find((item) => item.id === metric.id);
          const changed = change?.mode === mode && (previous?.current !== metric.current || previous?.previous !== metric.previous);
          return <div className={`wrapped-comparison-item${changed ? " is-value-changed" : ""}`} key={`${metric.id}-${mode}`}>
            <span>{metric.label}</span>
            <strong>{compact(metric.current, metric.unit)}</strong>
            <Delta metric={metric} />
            {metric.previous > 0 && metric.unit !== "%" && metric.delta !== 0 && (
              <small>{Math.abs(100 * metric.delta / metric.previous).toFixed(1)}% {metric.delta > 0 ? "more" : "less"}</small>
            )}
            <small>{compact(metric.previous, metric.unit)} in {comparison.previousLabel}</small>
          </div>;
        })}
      </div>
    </section>
  );
}
