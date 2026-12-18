import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Check, Download, Image, Share2, X } from "lucide-react";
import { buildWrappedShareFiles, createWrappedPreview, downloadWrappedShareFiles, WRAPPED_SHARE_SLIDES, WRAPPED_SHARE_THEMES } from "../../lib/wrappedShare.js";
import { useBackClose } from "../../lib/backClose.js";

const DEFAULT_SLIDES = ["highlights"];

export default function WrappedShareSheet({ open, onClose, stats, termLabel, userName }) {
  useBackClose(onClose, open);
  const [selected, setSelected] = useState(DEFAULT_SLIDES);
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
  const slides = WRAPPED_SHARE_SLIDES.filter((slide) => includeAttendance || slide.id !== "attendance");
  const exportKey = JSON.stringify([selected, termLabel, shareName, theme, includeAttendance]);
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
        const focusable = [...(sheetRef.current?.querySelectorAll("button:not(:disabled), input:not(:disabled)") || [])];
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
      const images = Object.fromEntries(WRAPPED_SHARE_SLIDES
        .filter((slide) => includeAttendance || slide.id !== "attendance")
        .map((slide) => {
          const position = selected.indexOf(slide.id);
          return [slide.id, createWrappedPreview(slide.id, stats, termLabel, shareName, theme, includeAttendance, position < 0 ? 1 : position + 1, position < 0 ? 1 : selected.length)];
        }));
      setPreviews({ stats, key: exportKey, images });
    }, 0);
    return () => clearTimeout(timer);
  }, [open, stats, termLabel, shareName, theme, selected, includeAttendance, exportKey]);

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
    setSelected((current) => {
      if (current.includes(id)) return current.length === 1 ? current : current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  function moveSlide(index, offset) {
    if (!document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      orderPositions.current = new Map(Array.from(orderRef.current.children, (row) => [row.dataset.slide, row.getBoundingClientRect().top]));
    }
    setStatus("");
    setSelected((current) => {
      const next = [...current];
      const target = index + offset;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function changeAttendance(value) {
    setIncludeAttendance(value);
    setStatus("");
    if (!value) setSelected((current) => {
      const remaining = current.filter((id) => id !== "attendance");
      return remaining.length ? remaining : DEFAULT_SLIDES;
    });
  }

  async function handleCreate(action) {
    if (busy) return;
    setBusy(true);
    setStatus("Creating your story…");
    try {
      const cached = prepared.current;
      const files = cached?.key === exportKey && cached.stats === stats
        ? cached.files
        : await buildWrappedShareFiles(selected, stats, termLabel, shareName, theme, includeAttendance);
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
            <span className="wrapped-share-kicker"><Image size={14} aria-hidden="true" /> Story builder</span>
            <h2 id="wrapped-share-title">Choose up to three slides</h2>
            <p>Each selection becomes a 1080 × 1920 image.</p>
          </div>
          <button ref={closeRef} type="button" className="wrapped-share-close" onClick={closeSheet} aria-label="Close story builder"><X size={18} /></button>
        </header>

        <fieldset className="wrapped-share-options" disabled={busy}>
          <button type="button" onClick={() => {
            setSelected(DEFAULT_SLIDES);
            setIncludeName(false);
            changeAttendance(false);
          }}>Highlights only</button>
          {userName && <label><input type="checkbox" checked={includeName} onChange={(event) => { setIncludeName(event.target.checked); setStatus(""); }} /> Include my name</label>}
          <label><input type="checkbox" checked={includeAttendance} onChange={(event) => changeAttendance(event.target.checked)} /> Include attendance</label>
        </fieldset>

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

        <div className="wrapped-slide-options">
          {slides.map((slide) => {
            const active = selected.includes(slide.id);
            const disabled = !active && selected.length >= 3;
            return (
              <button
                type="button"
                className={`wrapped-slide-option is-${slide.id}${active ? " is-selected" : ""}`}
                aria-pressed={active}
                disabled={busy || disabled}
                onClick={() => toggleSlide(slide.id)}
                key={slide.id}
              >
                {previews.stats === stats && previews.key === exportKey && <img className="wrapped-slide-preview" src={previews.images[slide.id]} alt="" />}
                <span className="wrapped-slide-shade" aria-hidden="true" />
                {active && <span className="wrapped-slide-number">Slide {selected.indexOf(slide.id) + 1}</span>}
                <span className="wrapped-slide-check" aria-hidden="true">{active && <Check size={14} />}</span>
                <strong>{slide.label}</strong>
                <span>{slide.description}</span>
              </button>
            );
          })}
        </div>

        {selected.length > 1 && (
          <ol ref={orderRef} className="wrapped-slide-order" aria-label="Export order">
            {selected.map((id, index) => {
              const label = slides.find((slide) => slide.id === id).label;
              return <li key={id} data-slide={id}>
                <span>{index + 1}. {label}</span>
                <button type="button" aria-label={`Move ${label} earlier`} disabled={busy || index === 0} onClick={() => moveSlide(index, -1)}><ArrowUp size={16} /></button>
                <button type="button" aria-label={`Move ${label} later`} disabled={busy || index === selected.length - 1} onClick={() => moveSlide(index, 1)}><ArrowDown size={16} /></button>
              </li>;
            })}
          </ol>
        )}
        <footer className="wrapped-share-actions">
          <p aria-live="polite">{status || `${selected.length} slide${selected.length === 1 ? "" : "s"} selected`}</p>
          <div className="wrapped-export-actions">
            <button type="button" className="wrapped-story-create" onClick={() => handleCreate("download")} disabled={busy}><Download size={16} /> Download</button>
            {typeof navigator.share === "function" && <button type="button" className="wrapped-story-create" onClick={() => handleCreate("share")} disabled={busy}><Share2 size={16} /> Share</button>}
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
