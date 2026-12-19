import { useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquare, X, CheckCircle, Send } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useBackClose } from "../lib/backClose.js";
import { useDialog, dialogProps } from "../hooks/useDialog.js";

export default function FeedbackWidget({ user, onClose }) {
  useBackClose(onClose);
  const dialogRef = useDialog(true, onClose);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: dbError } = await supabase.from("feedback").insert({
        user_id: user?.id || user?.user_id || "unknown",
        message: message.trim(),
        status: "pending"
      });
      if (dbError) throw dbError;
      setSubmitted(true);
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (err) {
      console.error("Feedback error:", err);
      setError(err.message || "Failed to submit feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="feedback-modal-overlay" onClick={onClose}>
      <div
        className="feedback-modal-card"
        ref={dialogRef}
        {...dialogProps(null, { labelledBy: "feedback-dialog-title" })}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="feedback-modal-head">
          <h2 id="feedback-dialog-title">
            <MessageSquare size={18} color="var(--violet)" aria-hidden="true" /> Submit Feedback
          </h2>
          <button type="button" className="feedback-modal-close" onClick={onClose} aria-label="Close feedback">
            <X size={18} />
          </button>
        </div>

        {submitted ? (
          <div role="status" className="feedback-modal-success">
            <CheckCircle size={48} style={{ margin: "0 auto 16px" }} />
            <h3>Thank You!</h3>
            <p>Your feedback has been sent to the admins.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <p className="feedback-modal-desc">
              Found a bug? Have a feature request? Let us know below.
            </p>
            <textarea
              className="feedback-modal-input"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="What's on your mind?"
              aria-label="Your feedback"
              rows={4}
            />
            {error && <div role="alert" className="feedback-modal-error">{error}</div>}
            <button
              type="submit"
              disabled={submitting || !message.trim()}
              className="feedback-modal-submit"
            >
              {submitting ? "Submitting..." : <><Send size={16} /> Send Feedback</>}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
