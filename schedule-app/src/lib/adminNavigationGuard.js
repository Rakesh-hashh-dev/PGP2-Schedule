export const ADMIN_NAVIGATION_EVENT='termflow:admin-navigation-pending';
// `stays` names edits that survive this move, so nobody is warned about losing them.
export function mayLeaveAdmin(target=globalThis.window,stays=[]) {
  if(!target)return true;
  const event=new CustomEvent(ADMIN_NAVIGATION_EVENT,{detail:{pending:[]}});
  target.dispatchEvent(event);
  const pending=[...new Set(event.detail.pending)].filter(label=>!stays.includes(label));
  return !pending.length || target.confirm(`Some admin edits have not been saved (${pending.join(', ')}). Leave and discard those unsaved edits? Saved private drafts remain available.`);
}
