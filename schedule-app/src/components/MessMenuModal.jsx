import { useAppControls } from '../lib/appControls.js';
import { istDate, istDay, istMinutes } from '../lib/messControls.js';
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UtensilsCrossed, X, Star, ThumbsUp, ThumbsDown, Clock3, Heart, CalendarDays, ArrowUpRight, LayoutGrid } from "lucide-react";
import { getMenuForDay, getMealTimes, getMessNotices } from "../data/messMenu.js";
import { MEAL_ICONS, WEEK_LABELS, mondayOf, toMin, fmt12, fmtIn, mealStatus, useMessData } from "../lib/messView.js";
import { readMobileUiVersion, supportsV2Viewport } from "../hooks/useMobileUiVersion.js";
import "../styles/mess.css";
import "../styles/mess-refresh.css";
import { useBackClose } from "../lib/backClose.js";

export function ItemChips({ items, small, favourites, onToggleFav, menu = false }) {
  return (
    <div className={menu ? "mess-dishes" : `mess-chips${small ? " small" : ""}`}>
      {items.map((it) => {
        const fav = favourites?.has(it);
        if (onToggleFav) {
          return (
            <button
              key={it}
              type="button"
              className={`${menu ? "mess-dish" : "mess-chip mess-chip-btn"}${fav ? " is-fav" : ""}`}
              onClick={() => onToggleFav(it)}
              aria-pressed={fav}
              title={fav ? "Remove from favourites" : "Add to favourites"}
              aria-label={menu ? `${it}, ${fav ? "remove from" : "add to"} favourites` : undefined}
            >
              {menu && <span>{it}</span>}
              <Star size={menu ? 14 : 11} className="mess-chip-star" fill={fav ? "currentColor" : "none"} aria-hidden="true" />
              {!menu && it}
            </button>
          );
        }
        return (
          <span key={it} className={`${menu ? "mess-dish" : "mess-chip"}${fav ? " is-fav" : ""}`}>
            {fav && <Star size={10} className="mess-chip-star" fill="currentColor" />}
            {it}
          </span>
        );
      })}
    </div>
  );
}

// Compact cohort rating control for one meal. Hidden entirely when ratings
// aren't available (migration not applied / signed out) via the parent guard.
export function MealRating({ mealId, stats, mine, onRate }) {
  const s = stats?.[mealId] || { up: 0, down: 0 };
  const total = s.up + s.down;
  const pct = total ? Math.round((s.up / total) * 100) : null;
  const my = mine?.[mealId];
  return (
    <div className="mess-rate" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`mess-rate-btn${my === 1 ? " on" : ""}`}
        onClick={() => onRate(mealId, my === 1 ? null : 1)}
        aria-pressed={my === 1}
        aria-label={`Like ${mealId}`}
      >
        <ThumbsUp size={13} />
      </button>
      <button
        type="button"
        className={`mess-rate-btn down${my === -1 ? " on" : ""}`}
        onClick={() => onRate(mealId, my === -1 ? null : -1)}
        aria-pressed={my === -1}
        aria-label={`Dislike ${mealId}`}
      >
        <ThumbsDown size={13} />
      </button>
      {total > 0 && (
        <span className="mess-rate-stat" title={`${s.up} up · ${s.down} down`}>
          {pct}% liked · {total}
        </span>
      )}
    </div>
  );
}

// Full-week mess menu — day tabs across the top, one card per meal. Purely
// presentational: favourites + ratings are passed in.
export default function MessMenuModal({ now, onClose, favourites, onToggleFav, ratings, initialFocus }) {
  useAppControls();
  useBackClose(onClose);
  const todayIdx = (istDay(now) + 6) % 7;
  const [monday, setMonday] = useState(() => mondayOf(initialFocus?.date || now));
  const [dayIdx, setDayIdx] = useState(() => initialFocus ? (istDay(initialFocus.date) + 6) % 7 : todayIdx);
  const [mealFilter, setMealFilter] = useState(initialFocus?.meal.id || "all");
  const dialogRef = useRef(null);
  const panelId = useId();
  const nowMin = istMinutes(now);
  const isV2 = readMobileUiVersion() === "v2" && supportsV2Viewport();

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (e.key !== "Tab") return;
      const controls = Array.from(dialogRef.current?.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), [tabindex="0"]') || []).filter(node => node.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    // Lock background scroll while the modal is open. The page scrolls on the
    // document element (html), so we lock both html and body — locking body
    // alone leaves the background scrollable (and its hover states live).
    const html = document.documentElement;
    const prevHtml = html.style.overflow;
    const prevGutter = html.style.scrollbarGutter;
    const prevBody = document.body.style.overflow;
    // Keep the document's scrollbar space reserved while scroll is locked.
    // Otherwise the page behind the modal widens by the scrollbar width.
    html.style.scrollbarGutter = "stable";
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      html.style.overflow = prevHtml;
      html.style.scrollbarGutter = prevGutter;
      document.body.style.overflow = prevBody;
    };
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current?.querySelector('.fs-modal-close')?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, []);

  const thisWeek = +monday === +mondayOf(now);
  const weekDays = WEEK_LABELS.map((label, i) => {
    const date = new Date(+monday + i * 86400000);
    return { label, date, menu: getMenuForDay(istDay(date), date) };
  });
  const isToday = thisWeek && dayIdx === todayIdx;
  const selected = weekDays[dayIdx];
  const MEAL_TIMES = getMealTimes(selected.date);
  const dayMenu = selected.menu;
  const totalItems = MEAL_TIMES.reduce((n, m) => n + (dayMenu[m.id]?.length || 0), 0);
  const savedItems = new Set(
    MEAL_TIMES.flatMap((meal) => dayMenu[meal.id] || []).filter((item) => favourites?.has(item))
  );
  const mealStates = MEAL_TIMES.map((meal) => ({
    ...meal,
    status: isToday ? mealStatus(meal, nowMin) : "upcoming",
  }));
  const focusMeal = isToday
    ? mealStates.find((meal) => meal.status === "now")
      || mealStates.find((meal) => meal.status === "upcoming")
      || mealStates[mealStates.length - 1]
    : mealStates[0];
  const focusStart = toMin(focusMeal.start);
  const FocusIcon = MEAL_ICONS[focusMeal.id];
  const overviewEyebrow = !isToday
    ? "Plan your day"
    : focusMeal.status === "now"
      ? "Serving now"
      : focusMeal.status === "upcoming"
        ? "Up next"
        : "Today complete";
  const overviewDetail = !isToday
    ? `${fmt12(focusMeal.start)} first serving`
    : focusMeal.status === "now"
      ? `Until ${fmt12(focusMeal.end)}`
      : focusMeal.status === "upcoming"
        ? `${fmtIn(focusStart - nowMin)} · ${fmt12(focusMeal.start)}`
        : "See you at breakfast tomorrow";
  const dateSub = isToday
    ? `Today · ${selected.date.toLocaleDateString([], { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`
    : selected.date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const weekRange = `${weekDays[0].date.toLocaleDateString([], { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} – ${weekDays[6].date.toLocaleDateString([], { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`;

  return createPortal(
    <div className={`fs-modal-overlay${isV2 ? " is-v2 mobile-ui-v2" : ""}`} onClick={onClose}>
      <div ref={dialogRef} className={`fs-modal-content mess-modal mess-menu-refresh${isV2 ? " is-v2" : ""}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Full mess menu">
        {isV2 && <span className="mess-modal-drag-handle" aria-hidden="true" />}
        <div className="fs-modal-header mess-modal-header">
          <div className="mess-modal-title">
            <span className="mess-modal-title-ico"><UtensilsCrossed size={17} /></span>
            <span className="mess-modal-title-text">
              <h3>Mess Menu</h3>
              <span className="mess-modal-sub">Weekly menu · {weekRange}</span>
            </span>
          </div>
          <div className="mess-modal-header-actions">
            {!isToday && <button type="button" className="mess-today-btn" onClick={() => { setMonday(mondayOf(now)); setDayIdx(todayIdx); setMealFilter("all"); }}><CalendarDays size={14} aria-hidden="true" /> Today</button>}
            <button type="button" className="fs-modal-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
          </div>
        </div>

        <div className="mess-weekstrip" role="tablist" aria-label="Choose a day">
          {weekDays.map((d, i) => (
            <button
              key={d.label}
              type="button"
              role="tab"
              aria-selected={i === dayIdx}
              aria-controls={panelId}
              id={`${panelId}-${i}`}
              aria-label={`${d.label} ${istDate(d.date).slice(-2)}${thisWeek && i === todayIdx ? " (today)" : ""}`}
              className={`mess-day${i === dayIdx ? " on" : ""}${thisWeek && i === todayIdx ? " is-today" : ""}`}
              onClick={() => setDayIdx(i)}
              onKeyDown={(event) => {
                let next;
                if (event.key === "ArrowRight") next = (i + 1) % weekDays.length;
                else if (event.key === "ArrowLeft") next = (i - 1 + weekDays.length) % weekDays.length;
                else if (event.key === "Home") next = 0;
                else if (event.key === "End") next = weekDays.length - 1;
                else return;
                event.preventDefault();
                setDayIdx(next);
                event.currentTarget.parentElement?.children[next]?.focus();
              }}
              tabIndex={i === dayIdx ? 0 : -1}
            >
              <span className="mess-day-dow">{d.label}</span>
              <span className="mess-day-num">{Number(istDate(d.date).slice(-2))}</span>
              {i === todayIdx && <span className="mess-day-dot" aria-hidden="true" />}
            </button>
          ))}
        </div>

        <div className="mess-meal-filters" role="group" aria-label="Filter meals">
          <button type="button" aria-pressed={mealFilter === "all"} onClick={() => setMealFilter("all")}><LayoutGrid size={14} aria-hidden="true" />All meals</button>
          {MEAL_TIMES.map(meal => {
            const Icon = MEAL_ICONS[meal.id];
            return <button type="button" key={meal.id} className={`mess-acc-${meal.id}`} aria-pressed={mealFilter === meal.id} onClick={() => setMealFilter(meal.id)}><Icon size={14} aria-hidden="true" />{meal.label}</button>;
          })}
        </div>

        <div className="fs-modal-body mess-modal-body" id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${dayIdx}`} tabIndex={0} key={dayIdx}>
          <button type="button" className={`mess-day-overview mess-acc-${focusMeal.id}`} onClick={() => setMealFilter(focusMeal.id)} aria-label={`${overviewEyebrow}: ${focusMeal.label}. View dishes`}>
            <span className="mess-overview-icon"><FocusIcon size={25} aria-hidden="true" /></span>
            <span className="mess-overview-copy">
              <span className="mess-overview-eyebrow">{overviewEyebrow}</span>
              <strong>{focusMeal.label}</strong>
              <span>{overviewDetail}</span>
              <span className="mess-overview-dishes">{(dayMenu[focusMeal.id] || []).slice(0, 2).join(" · ")}</span>
            </span>
            <span className="mess-overview-side">
              {savedItems.size > 0 && <span className="mess-overview-favs"><Heart size={12} fill="currentColor" /> {savedItems.size} saved</span>}
              <span className="mess-overview-total">{totalItems} dishes {isToday ? "today" : "on menu"}</span>
              <ArrowUpRight size={19} aria-hidden="true" />
            </span>
          </button>

          <div className="mess-menu-guide">
            {getMessNotices(now).map(n => <p className="mess-control-notice" key={n.id}>{n.text}</p>)}
            <div className="mess-guide-heading"><strong>{dateSub}</strong><span>{MEAL_TIMES.length} meals · {totalItems} dishes</span></div>
            <p className="mess-fav-hint"><Star size={11} /> Tap any dish to save it</p>
          </div>

          <div className="mess-meal-grid">
          {mealStates.filter(meal => mealFilter === "all" || meal.id === mealFilter).map((m) => {
            const Icon = MEAL_ICONS[m.id];
            const items = dayMenu[m.id] || [];
            const st = m.status;
            const startMin = toMin(m.start);
            const isNext = isToday && st === "upcoming" && m.id === focusMeal.id;
            return (
              <section key={m.id} className={`mess-meal-card mess-acc-${m.id} is-${st}${st === "past" ? " is-past" : ""}${isNext ? " is-next" : ""}`}>
                <span className="mess-meal-spine" aria-hidden="true" />
                <div className="mess-meal-card-head">
                  <span className="mess-meal-icon"><Icon size={16} /></span>
                  <span className="mess-meal-heading">
                    <h4 className="mess-meal-name">{m.label}</h4>
                    <span className="mess-meal-time">
                      <span className="mess-meal-hours"><Clock3 size={12} aria-hidden="true" />{fmt12(m.start)} – {fmt12(m.end)}</span>
                    </span>
                  </span>
                  <span className="mess-meal-status">
                    {isToday && st === "now"
                      ? <span className="mess-status-pill is-live"><span className="mess-chip-dot" />Serving now</span>
                      : isToday && isNext
                        ? <span className="mess-status-pill is-next">Next · {fmtIn(startMin - nowMin)}</span>
                        : isToday && st === "upcoming"
                          ? <span className="mess-status-pill">{fmtIn(startMin - nowMin)}</span>
                        : isToday && st === "past"
                          ? <span className="mess-status-pill is-done">Served</span>
                          : null}
                  </span>
                </div>
                {items.length > 0
                  ? <ItemChips items={items} favourites={favourites} onToggleFav={onToggleFav} menu />
                  : <div className="mess-meal-empty">Not served</div>}
                <div className="mess-meal-footer">
                  <span>{items.length} item{items.length === 1 ? "" : "s"}</span>
                  {ratings && isToday && (
                    <MealRating mealId={m.id} stats={ratings.stats} mine={ratings.mine} onRate={ratings.onRate} />
                  )}
                </div>
              </section>
            );
          })}
          </div>
          <p className="mess-menu-disclaimer">Please note that the menu is subject to minor changes or substitutions depending on the availability and procurement of certain food items. In such cases, suitable alternatives may be provided. -IMC</p>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Self-contained entry point for the ⋯ Tools menu: owns its own favourites +
// ratings so it works from any view, independent of the Today card.
export function MessMenuStandalone({ now, userId, onClose }) {
  const { favourites, toggleFav, ratings } = useMessData(now, userId);
  return <MessMenuModal now={now} onClose={onClose} favourites={favourites} onToggleFav={toggleFav} ratings={ratings} />;
}
