import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { seenKey } from "../lib/feedbackInbox.js";
import "../styles/feedback-inbox.css";

export default function FeedbackLauncher({ userId, open, onOpen }) {
  const [compact, setCompact] = useState(false);
  const [unread, setUnread] = useState(false);
  const [intro] = useState(() => {
    try { return !sessionStorage.getItem("tf.feedback.intro"); } catch { return false; }
  });

  useEffect(() => {
    try { sessionStorage.setItem("tf.feedback.intro", "1"); } catch { /* optional */ }
    let timer;
    function scroll() {
      setCompact(true);
      clearTimeout(timer);
      timer = setTimeout(() => setCompact(false), 850);
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("scroll", scroll); };
  }, []);

  useEffect(() => {
    if (!userId || open) return;
    let cancelled = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const { data, error } = await supabase.rpc("feedback_last_reply");
        if (!cancelled && !error) setUnread(!!data && Date.parse(data) > Number(localStorage.getItem(seenKey(userId))));
      } catch { /* Badge is optional when offline. */ }
    }
    refresh();
    const timer = setInterval(refresh, 120000);
    document.addEventListener("visibilitychange", refresh);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [userId, open]);

  return <button type="button" className="tf-feedback-fab" aria-label={unread ? "Give feedback, new reply" : "Give feedback"}
    aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} data-intro={intro} data-small={compact}
    tabIndex={open ? -1 : 0} aria-hidden={open || undefined}>
    {open ? <X size={18}/> : <MessageCircle size={18}/>}<span>Feedback</span>
    {unread && !open && <i aria-hidden="true"/>}
  </button>;
}
