import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Image, Share2, X } from "lucide-react";
import { buildWrappedShareFiles, createWrappedPreview, downloadWrappedShareFiles, availableSlides, WRAPPED_SHARE_FORMATS, WRAPPED_SHARE_THEMES } from "../../lib/wrappedShare.js";
import { useBackClose } from "../../lib/backClose.js";

const DEFAULT_SLIDES = ["highlights"];

export default function WrappedShareSheet({ open, onClose, stats, termLabel, userName, initialCard, companion, comparison }) {
  useBackClose(onClose, open);
  const restricted = initialCard === "personality" && stats.archetype.id === "consistent";
  const [choices, setSelected] = useState(restricted ? DEFAULT_SLIDES : [initialCard || "highlights"]);
  const [format, setFormat] = useState("story");
  const [template, setTemplate] = useState("premium");
  const [cursor, setCursor] = useState(0);
  const [zoom, setZoom] = useState(false);
  const size = WRAPPED_SHARE_FORMATS.find(item => item.id === format);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [theme, setTheme] = useState("aurora");
  const [includeName, setIncludeName] = useState(false);
  const [includeAttendance, setIncludeAttendance] = useState(false);
  const [previews, setPreviews] = useState({});
  const prepared = useRef(null);
  const closeRef = useRef(null);
  const sheetRef = useRef(null);
  const orderRef = useRef(null);
  const orderPositions = useRef(null);
  const shareName = includeName ? userName : undefined;
  const options = { companion, comparison, format, template };
  const slides = availableSlides(stats, includeAttendance, options);
  const allowed = choices.filter(id => slides.some(slide => slide.id === id));
  const selected = allowed.length ? allowed : DEFAULT_SLIDES;
  const position = Math.min(cursor, selected.length - 1);
  const current = selected[position];
  const exportKey = JSON.stringify([selected, termLabel, shareName, theme, includeAttendance, options]);
  const closeSheet = useCallback(() => {
    setStatus("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => closeRef.current?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeSheet();
      if (event.key === "Tab") {
        const focusable = [...sheetRef.current.querySelectorAll("button:enabled, input:enabled")].filter(node => node.getClientRects().length);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [open, closeSheet]);

  useEffect(() => {
    if (!open || !stats) return undefined;
    const timer = setTimeout(() => {
      try {
        const image = createWrappedPreview(current, stats, termLabel, shareName, theme, includeAttendance, position + 1, selected.length, { companion, comparison, format, template });
        setPreviews({ stats, key: exportKey, current, image });
      } catch (error) {
        setStatus(error.message);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [open, stats, current, position, termLabel, shareName, theme, selected.length, includeAttendance, exportKey, companion, comparison, format, template]);

  useLayoutEffect(() => {
    const before = orderPositions.current;
    orderPositions.current = null;
    if (!before || !open) return undefined;
    const rows = [...(orderRef.current?.children ?? [])];
    const shifts = rows.map((row) => (before.get(row.dataset.slide) ?? row.getBoundingClientRect().top) - row.getBoundingClientRect().top);
    const animations = rows.flatMap((row, index) => shifts[index] && row.animate ? [
      row.animate([{ transform: `translateY(${shifts[index]}px)` }, { transform: "translateY(0)" }], {
        duration: 220, easing: "cubic-bezier(.2,.7,.3,1)",
      }),
    ] : []);
    return () => animations.forEach((animation) => animation.cancel());
  }, [open, selected]);

  if (!open || !stats) return null;

  function toggleSlide(id) {
    setStatus("");
    if (selected.includes(id)) {
      if (selected.length === 1) return;
      setSelected(selected.filter(item => item !== id));
      setCursor(0);
    } else if (selected.length < 3) {
      setCursor(selected.length);
      setSelected([...selected, id]);
    }
  }

  function moveSlide(index, offset) {
    if (!document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      orderPositions.current = new Map(Array.from(orderRef.current.children, (row) => [row.dataset.slide, row.getBoundingClientRect().top]));
    }
    setStatus("");
    const next = [...selected];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    setSelected(next);
    setCursor(target);
  }

  function changeAttendance(value) {
    setIncludeAttendance(value);
    setStatus("");
    setCursor(0);
    if (value && restricted && selected.length === 1 && selected[0] === "highlights") setSelected(["personality"]);
    if (!value) {
      const remaining = selected.filter(id => id !== "attendance" && !(stats.archetype.id === "consistent" && id === "personality"));
      setSelected(remaining.length ? remaining : DEFAULT_SLIDES);
    }
  }

  async function handleCreate(action) {
    if (busy) return;
    setBusy(true);
    setStatus("Preparing images…");
    try {
      if (action === "copy") {
        const image = buildWrappedShareFiles(selected, stats, termLabel, shareName, theme, includeAttendance, options)
          .then(files => files[position].blob);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
        setStatus("Current card copied.");
        return;
      }
      const cached = prepared.current;
      const files = cached?.key === exportKey && cached.stats === stats
        ? cached.files
        : await buildWrappedShareFiles(selected, stats, termLabel, shareName, theme, includeAttendance, options);
      prepared.current = { key: exportKey, stats, files };
      if (!files.length) throw new Error("The images could not be created.");
      if (action === "share") {
        const shareFiles = files.map((item) => item.file);
        if (!shareFiles.every(Boolean) || !navigator.canShare?.({ files: shareFiles })) {
          setStatus("File sharing is unavailable on this device. Use Download.");
          return;
        }
        await navigator.share({ files: shareFiles, title: "TermFlow Wrapped" });
        setStatus("Shared successfully.");
      } else {
        downloadWrappedShareFiles(files);
        setStatus(`${files.length} story image${files.length === 1 ? "" : "s"} downloaded.`);
      }
    } catch (error) {
      if (error?.name === "AbortError") setStatus("Share cancelled.");
      else if (error?.name === "NotAllowedError" && action === "share") setStatus("Your images are ready. Tap Share again or use Download.");
      else setStatus(error?.message || "Could not create the story images. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="wrapped-share-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSheet(); }}>
      <section ref={sheetRef} className="wrapped-share-sheet" role="dialog" aria-modal="true" aria-labelledby="wrapped-share-title">
        <header className="wrapped-share-head">
          <div>
            <span className="wrapped-share-kicker"><Image size={14} aria-hidden="true" /> Share recap</span>
            <h2 id="wrapped-share-title">Create your cards</h2>
            <p>1080 × {size.height} px · PNG</p>
          </div>
          <button ref={closeRef} type="button" className="wrapped-share-close" onClick={closeSheet} aria-label="Close share recap"><X size={18} /></button>
        </header>

        <div className="wrap-studio" data-zoom={zoom}>
          <div className="wrap-proof">
            {previews.stats === stats && previews.key === exportKey && previews.current === current &&
              <button className="wrap-zoom" aria-label={zoom ? "Shrink preview" : "Enlarge preview"} aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
                <img src={previews.image} alt={slides.find(item => item.id === current).label + " preview"} />
              </button>}
            <div>
              <button aria-label="Previous preview" disabled={!position} onClick={() => setCursor(position - 1)}><ChevronLeft /></button>
              <span aria-live="polite">{position + 1} / {selected.length}</span>
              <button aria-label="Next preview" disabled={position === selected.length - 1} onClick={() => setCursor(position + 1)}><ChevronRight /></button>
            </div>
          </div>
          <div className="wrap-editor" hidden={zoom}>
            <h3>Choose up to three cards</h3>
            <div className="wrap-choices">
              {slides.map(slide => {
                const rank = selected.indexOf(slide.id);
                return <button key={slide.id} disabled={busy || (rank < 0 && selected.length === 3)} aria-pressed={rank >= 0}
                  onClick={() => toggleSlide(slide.id)}>{rank >= 0 && <b>{rank + 1}</b>}{slide.label}</button>;
              })}
            </div>
            <fieldset className="wrapped-share-options" disabled={busy}>
              <button type="button" onClick={() => {
                setSelected(DEFAULT_SLIDES);
                setIncludeName(false);
                setIncludeAttendance(false);
                setCursor(0);
                setStatus("");
              }}>Reset cards</button>
              {userName && <label><input type="checkbox" checked={includeName} onChange={(event) => { setIncludeName(event.target.checked); setStatus(""); }} /> Include my name</label>}
              {!!stats.marked && <label><input type="checkbox" checked={includeAttendance} onChange={(event) => changeAttendance(event.target.checked)} /> Include attendance</label>}
              {stats.archetype.id === "consistent" && !includeAttendance && <small>Personality includes your attendance rate. Enable attendance to add this card.</small>}
            </fieldset>

            <h3>Size</h3>
            <div className="wrap-choices">
              {WRAPPED_SHARE_FORMATS.map(item => <button key={item.id} disabled={busy} aria-pressed={format === item.id}
                onClick={() => { setFormat(item.id); setStatus(""); }}>{item.label}</button>)}
            </div>
            <h3>Layout</h3>
            <div className="wrap-choices">
              {[["premium", "Premium infographics"], ["bloom", "Bloom"], ["minimal", "Minimal"]].map(([id, label]) => <button key={id} disabled={busy} aria-pressed={template === id}
                onClick={() => { setTemplate(id); setStatus(""); }}>{label}</button>)}
            </div>
            <div className="wrapped-theme-picker" role="group" aria-label="Story color theme">
              <span>Choose a look</span>
              <div>
                {WRAPPED_SHARE_THEMES.map((option) => (
                  <button type="button" disabled={busy} className={theme === option.id ? "is-selected" : ""} aria-pressed={theme === option.id} onClick={() => { setTheme(option.id); setStatus(""); }} key={option.id}>
                    <i style={{ background: option.swatch }} aria-hidden="true" />{option.label}
                  </button>
                ))}
              </div>
            </div>

            {selected.length > 1 && (
              <ol ref={orderRef} className="wrapped-slide-order" aria-label="Export order">
                {selected.map((id, index) => {
                  const label = slides.find((slide) => slide.id === id).label;
                  return <li key={id} data-slide={id}>
                    <button className="wrap-select" aria-pressed={position === index} onClick={() => setCursor(index)}>{index + 1}. {label}</button>
                    <button type="button" aria-label={`Move ${label} earlier`} disabled={busy || index === 0} onClick={() => moveSlide(index, -1)}><ArrowUp size={16} /></button>
                    <button type="button" aria-label={`Move ${label} later`} disabled={busy || index === selected.length - 1} onClick={() => moveSlide(index, 1)}><ArrowDown size={16} /></button>
                  </li>;
                })}
              </ol>
            )}
          </div>
        </div>
        <footer className="wrapped-share-actions">
          <p aria-live="polite">{status || `${selected.length} slide${selected.length === 1 ? "" : "s"} selected`}</p>
          <div className="wrapped-export-actions">
            {navigator.clipboard?.write && typeof ClipboardItem !== "undefined" &&
              <button type="button" className="wrapped-story-create" onClick={() => handleCreate("copy")} disabled={busy}>Copy card</button>}
            <button type="button" className="wrapped-story-create" onClick={() => handleCreate("download")} disabled={busy}><Download size={16} /> Download</button>
            {typeof navigator.share === "function" && <button type="button" className="wrapped-story-create" onClick={() => handleCreate("share")} disabled={busy}><Share2 size={16} /> Share</button>}
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
