import { useEffect, useRef } from "react";
import { Award, Compass, Layers, MoonStar, Mountain, Sunrise } from "lucide-react";

const motifs = {
  consistent: [Award, "#fabe54", 12],
  morning: [Sunrise, "#ff875e", 18],
  evening: [MoonStar, "#ab94ff", 7],
  peak: [Mountain, "#ff7298", 5],
  specialist: [Layers, "#64ceff", 8],
  steady: [Compass, "#62deb8", 10],
};

export function WrappedArt({ identity, term = 0, children }) {
  const [Icon, color, petals] = motifs[identity] || motifs.steady;
  const count = identity ? petals : 18;
  return (
    <div className="wrap-art" aria-hidden="true" style={{ "--bloom": color, "--tilt": (parseInt(term, 10) || 0) * 17 + "deg" }}>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ transform: `rotate(${360 * i / count}deg) translateY(-52%) rotate(30deg)` }} />
      ))}
      <span>{children || <Icon size="55%" strokeWidth={1.7} />}</span>
    </div>
  );
}

export function CountUp({ value }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame;
    const start = performance.now();
    function draw(now) {
      const t = document.hidden ? 1 : Math.min(1, (now - start) / 700);
      node.textContent = t === 1 ? value : Math.round(Number(value) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref}>{value}</span>;
}
