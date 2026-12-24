import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Bug, CalendarDays, CheckCircle, ChevronRight, Heart, History, Lightbulb, MessageCircle, Send, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useBackClose } from "../lib/backClose.js";
import { useDialog, dialogProps } from "../hooks/useDialog.js";
import { categories, readDraft, sendReport } from "../lib/feedbackInbox.js";
import { imageFromFile } from "../lib/feedbackImage.js";
import FeedbackImage from "./FeedbackImage.jsx";
import { FeedbackHistory } from "./FeedbackThread.jsx";

const icons = { bug: Bug, idea: Lightbulb, schedule: CalendarDays, thanks: Heart, other: MessageCircle };
const reactions = ["😞", "😕", "😐", "🙂", "😍"];
const titles = { home:"Help improve TermFlow", history:"My feedback", sent:"Feedback sent" };

export default function FeedbackWidget({ userId, context, onClose }) {
  const key = "tf.feedback.draft." + userId;
  const [draft, setDraft] = useState(() => readDraft(key,context));
  const [page, setPage] = useState(draft.category ? "form" : "home");
  const [busy, setBusy] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [volatile, setVolatile] = useState(false);
  const sending = useRef(false);
  const close = () => { if (!sending.current && !processing) onClose(); };
  useBackClose(close);
  const ref = useDialog(true,close);
  const category = categories[draft.category];
  const locked = busy || processing;

  useEffect(() => {
    ref.current?.focus({preventScroll:true});
    if (ref.current) ref.current.scrollTop = 0;
  }, [page,ref]);

  function change(patch) {
    const next = {...draft,...patch,request:crypto.randomUUID()};
    setDraft(next);
    try {
      sessionStorage.setItem(key,JSON.stringify(next));
      setVolatile(false);
    } catch {
      sessionStorageSafeRemove();
      setVolatile(true);
    }
    setError("");
  }
  function reset() {
    sessionStorageSafeRemove();
    setDraft(readDraft(key,context));
    setPage("home");
    setVolatile(false);
    setError("");
  }
  function sessionStorageSafeRemove() {
    try { sessionStorage.removeItem(key); } catch { /* optional */ }
  }
  async function loadImage(read) {
    if (locked) return;
    setProcessing(true);
    setError("");
    try { change({image:await read()}); }
    catch (err) {
      if (err.name !== "NotAllowedError") setError(err.name === "Error" ? err.message : "Could not read that screenshot. Try a PNG or JPEG.");
    } finally { setProcessing(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if (!draft.message.trim() || sending.current || locked) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await sendReport(supabase,userId,draft);
      sessionStorageSafeRemove();
      setDraft(readDraft(key,context));
      setPage("sent");
    } catch (err) {
      setError(err.name === "Error" ? err.message : "Could not send. Check your connection and retry.");
    } finally { sending.current=false; setBusy(false); }
  }
  return createPortal(<div className="fb-overlay" onClick={close}>
    <div className="fb-panel" ref={ref} {...dialogProps(null,{labelledBy:"fb-title"})}
      onClick={e => e.stopPropagation()} onPaste={e => {
        const file = e.clipboardData.files[0];
        if (page === "form" && file && !draft.image) { e.preventDefault(); loadImage(() => imageFromFile(file)); }
      }}>
      <header>
        {["form","history"].includes(page) ? <button disabled={locked} type="button" aria-label="Back to feedback options"
          onClick={() => { setPage("home"); setError(""); }}><ArrowLeft/></button> : <MessageCircle/>}
        <h2 id="fb-title">{titles[page] || category.label}</h2>
        <button type="button" aria-label="Close feedback" disabled={locked} onClick={close}><X/></button>
      </header>
      {page === "home" && <>
        <p>How’s your experience?</p>
        <div className="fb-rating" role="group" aria-label="Optional rating">
          {reactions.map((emoji,i) => <button key={emoji} aria-label={(i+1)+" out of 5"} aria-pressed={draft.rating===i+1}
            onClick={() => change({rating:draft.rating===i+1 ? null : i+1})}>{emoji}</button>)}
        </div>
        <p>What would you like to share?</p>
        {Object.entries(categories).map(([id,item]) => {
          const Icon=icons[id];
          return <button className="fb-option" key={id} onClick={() => { change({category:id}); setPage("form"); }}>
            <Icon/>{item.label}{draft.category===id && <small>Draft</small>}<ChevronRight/>
          </button>;
        })}
        <button className="fb-option fb-history" onClick={() => setPage("history")}><History/>My feedback<ChevronRight/></button>
      </>}
      {page === "history" && <FeedbackHistory client={supabase} userId={userId}/>}
      {page === "sent" && <div className="fb-success" role="status">
        <CheckCircle/><h3>Thank you!</h3><p>Your feedback was sent to the TermFlow admins.</p>
        <button onClick={() => setPage("history")}>My feedback</button> <button onClick={close}>Done</button>
      </div>}
      {page === "form" && <form onSubmit={submit}>
        <fieldset disabled={locked}>
          {draft.context && <button type="button" className="fb-context" aria-label="Remove page and version" onClick={() => change({context:null})}>
            {draft.context}<X/></button>}
          {category.fields?.map(field => <label key={field}>{field} <small>optional</small>
            <input value={draft[field] || ""} type={field==="Date" ? "date" : "text"} maxLength={120}
              onChange={e => change({[field]:e.target.value})}/>
          </label>)}
          <label>{category.prompt}
            <textarea required maxLength={2000} rows={4} value={draft.message} onChange={e => change({message:e.target.value})}/>
          </label>
          <div className="fb-row"><small>{volatile ? "Draft storage unavailable" : "Draft kept in this tab"}</small><small>{draft.message.length}/2000</small></div>
          <FeedbackImage image={draft.image} busy={locked} change={image => change({image})} load={loadImage}/>
          <small>Sent with your account to TermFlow admins.{draft.rating ? " Rating · "+draft.rating+"/5" : ""}</small>
          {processing && <p role="status">Preparing screenshot…</p>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="fb-send" disabled={locked || !draft.message.trim()}><Send/>{busy ? "Sending…" : "Send feedback"}</button>
          <button type="button" className="fb-discard" onClick={reset}>Discard draft</button>
        </fieldset>
      </form>}
    </div>
    <span aria-hidden="true" className="fb-close-pill"><X size={18}/></span>
  </div>,document.body);
}
