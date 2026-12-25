// Sends an admin's reply to one feedback message. Shared by the current admin and the admin site.
// It shows nothing itself: `text` is what the current admin alerts, `plain` is for the admin site.
import { supabase } from '../../lib/supabase';
import { missingRpc } from '../../lib/feedbackInbox.js';
import { logAdminAction } from '../../lib/adminAudit.js';
import { feedbackState } from '../../lib/adminWorkflow.js';

export async function sendFeedbackReply(admin, item, message) {
  const {
    admin_id, feedbackTriage, pushToUserIds, responseTrackingUnavailable, setFeedbackList, setFeedbackTriage,
    setReplyVersion, setWorkflowMessage, triageUnavailable,
  } = admin;
  const { error } = await supabase.rpc("add_feedback_message", {
    p_id: item.id, p_message: message, p_request: crypto.randomUUID(), p_admin: true,
  });
  if (error && !missingRpc(error)) return { ok: false, text: "Reply could not be saved. No notification sent.", plain: "Your reply wasn't saved, and the student wasn't notified. Try again." };
  if (!error) {
    setReplyVersion(n => n + 1);
    setFeedbackList(list => list.map(row => row.id === item.id ?
      {...row, activity: {...row.activity, awaiting_reply:false}} : row));
  }
  const result = await pushToUserIds([item.user_id], {
    title: "Reply from TermFlow admin", body: error ? message : "Open My feedback to read your reply.",
  });
  if (!result?.ok) {
    return error
      ? { ok: false, text: "Reply push failed.", plain: "The notification couldn't be sent. Try again." }
      : { ok: true, text: "Reply saved to My feedback. Push notification failed.", plain: "Reply saved, but the notification couldn't be sent. The student sees it in My feedback." };
  }
  await logAdminAction(admin_id, "feedback_reply", { feedback: item.id });
  const prior = feedbackTriage[String(item.id)];
  if (prior?.first_reply_queued_at) return { ok: true, text: "Reply push queued.", plain: "Reply sent." };
  if (triageUnavailable || responseTrackingUnavailable) return { ok: true, text: "Reply push queued, but response tracking is unavailable.", plain: "Reply sent. The reply time couldn't be recorded." };
  const state = feedbackState(item, feedbackTriage);
  const row = { feedback_id: String(item.id), status: state.status, severity: state.severity, owner_id: state.ownerId || null, response_target_hours: prior?.response_target_hours || 48, first_reply_queued_at: new Date().toISOString(), updated_by: admin_id, updated_at: new Date().toISOString() };
  const saved = await supabase.from("admin_feedback_triage").upsert(row, { onConflict: "feedback_id" }).select().single();
  if (saved.error) {
    setWorkflowMessage(`Reply push queued, but response tracking failed: ${saved.error.message}`);
    return { ok: true, text: "Reply push queued, but response tracking could not be saved.", plain: "Reply sent. The reply time couldn't be saved." };
  }
  setFeedbackTriage(current => ({ ...current, [String(item.id)]: saved.data }));
  return { ok: true, text: "Reply push queued and response time recorded.", plain: "Reply sent." };
}
