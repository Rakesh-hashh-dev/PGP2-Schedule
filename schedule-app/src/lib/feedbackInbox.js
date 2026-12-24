export const categories = {
  bug: { label: "Report a bug", prompt: "What happened? What did you expect?", fields: ["Affected page"] },
  idea: { label: "Suggest a feature", prompt: "What would you like to see?", fields: ["How would it help?"] },
  schedule: { label: "Incorrect schedule", prompt: "What needs correcting?", fields: ["Subject", "Date", "Session"] },
  thanks: { label: "Appreciation", prompt: "What worked well?" },
  other: { label: "Other", prompt: "What's on your mind?" },
};

export const statusLabels = { pending: "Submitted", investigating: "In review", planned: "Planned", resolved: "Resolved", duplicate: "Duplicate" };
export const missingRpc = error => ["PGRST202", "42883"].includes(error?.code);
export const seenKey = user => "tf.feedback.seen." + user;

export function formatReport(draft) {
  const category = categories[draft.category];
  return [
    category.label + (draft.rating ? " · " + draft.rating + "/5" : ""),
    draft.message.trim(),
    ...(category.fields || []).map(key => draft[key]?.trim() && key + " · " + draft[key].trim()),
    draft.context && "From " + draft.context,
  ].filter(Boolean).join("\n");
}

export async function sendReport(client, userId, draft) {
  if (!userId) throw new Error("Sign in to send feedback.");
  const message = formatReport(draft);
  const { error } = await client.rpc("submit_feedback", {
    p_request: draft.request, p_message: message, p_image: draft.image?.split(",")[1] || null,
  });
  if (!error) return;
  if (error.code === "PT429") throw new Error("Submission limit reached. Please try again later.");
  if (!missingRpc(error)) throw new Error("Could not confirm delivery. Check your connection and retry.");
  if (draft.image) throw new Error("Screenshot storage isn’t available yet. Remove the image to send text only.");
  const result = await client.from("feedback").insert({ user_id: userId, message, status: "pending" });
  if (result.error) throw new Error("Could not send feedback. Check your connection and retry.");
}

export function readDraft(key, context) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key));
    if (draft?.request && typeof draft.message === "string" && (!draft.category || categories[draft.category])) return draft;
  } catch { /* Private browsing can disable storage. */ }
  return { context, message: "", request: crypto.randomUUID() };
}
