import { useEffect, useState, useRef } from "react";
import { missingRpc, seenKey, statusLabels } from "../lib/feedbackInbox.js";
import "../styles/feedback-inbox.css";

const stamp = date => new Date(date).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function FeedbackThread({ client, id, admin = false, refresh }) {
  const [thread, setThread] = useState(null);
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef(null);

  useEffect(() => {
    let ignore = false;
    async function read() {
      try {
        const { data, error } = await client.rpc("feedback_thread", { p_id: id });
        if (ignore) return;
        if (error || !data) throw new Error();
        setThread(data);
        setError("");
      } catch { if (!ignore) setError("Conversation unavailable. Try refreshing."); }
    }
    read();
    return () => { ignore = true; };
  }, [client, id, revision, refresh]);

  async function followUp(e) {
    e.preventDefault();
    if (busy || !message.trim()) return;
    setBusy(true);
    request.current ||= crypto.randomUUID();
    try {
      const { error } = await client.rpc("add_feedback_message", {
        p_id:id, p_request:request.current, p_message:message.trim(), p_admin:false,
      });
      if (error) throw error;
      request.current = null;
      setMessage("");
      reload(n => n+1);
    } catch { setError("Could not send. Retry your follow-up."); }
    finally { setBusy(false); }
  }

  return <div className="fb-thread">
    {error && <p role="alert">{error}</p>}
    {!thread && !error && <small>Loading conversation…</small>}
    {thread?.image && <details><summary>Screenshot</summary><img alt="Report attachment" src={"data:image/jpeg;base64,"+thread.image}/></details>}
    {thread?.messages.map(m => <div className="fb-note" key={m.id} data-admin={m.admin}>
      <b>{m.admin ? "TermFlow admin" : admin ? "Student" : "You"}</b> <small>{stamp(m.created_at)}</small><p>{m.message}</p>
    </div>)}
    {thread && !thread.messages.length && <small>No replies yet.</small>}
    {thread && !admin && <form onSubmit={followUp}>
      <textarea aria-label="Follow-up" rows={2} maxLength={2000} placeholder="Add a follow-up…" disabled={busy}
        value={message} onChange={e => { request.current = null; setMessage(e.target.value); }}/>
      <button disabled={busy || !message.trim()}>{busy ? "Sending…" : "Send follow-up"}</button>
    </form>}
    <button type="button" onClick={() => reload(n => n+1)}>Refresh conversation</button>
  </div>;
}

export function FeedbackHistory({ client, userId }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  const [selected, select] = useState(null);
  const [seen] = useState(() => {
    try { return Number(localStorage.getItem(seenKey(userId))); } catch { return 0; }
  });
  useEffect(() => {
    let ignore = false;
    async function read() {
      try {
        const { data, error } = await client.rpc("feedback_history");
        if (ignore) return;
        if (missingRpc(error)) return setError("Feedback history isn’t enabled yet. You can still send text feedback.");
        if (error) throw error;
        setError("");
        setItems(data);
        const latest = data.reduce((n,item) => Math.max(n, Date.parse(item.latest_reply) || 0),0);
        try { if (latest) localStorage.setItem(seenKey(userId), String(latest)); } catch { /* optional */ }
      } catch { if (!ignore) setError("Could not load your feedback."); }
    }
    read();
    return () => { ignore = true; };
  }, [client,userId,revision]);
  return <>
    {error && <p role="status">{error}</p>}
    {!items && !error && <p>Loading your feedback…</p>}
    {items?.length === 0 && <p>Your reports and admin replies will appear here.</p>}
    {items?.map(item => <article key={item.id} className="fb-ticket">
      <button aria-expanded={selected === item.id} onClick={() => select(selected === item.id ? null : item.id)}>
        <span><b>{statusLabels[item.status] || item.status}</b> {Date.parse(item.latest_reply) > seen && " · New reply"}</span>
        <small>{stamp(item.created_at)}</small>
        <span>{item.message}</span>
      </button>
      {selected === item.id && <FeedbackThread client={client} id={item.id} refresh={revision}/>}
    </article>)}
    <button onClick={() => reload(n=>n+1)}>Refresh history</button>
  </>;
}
