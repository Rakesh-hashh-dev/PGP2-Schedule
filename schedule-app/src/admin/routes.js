// The admin site's pages. `tab` is the area of the shared admin state a page works
// in, which also decides who may edit there (see areaCapability in useAdminWorkspace).
export const PAGES = [
  { id: 'home', label: 'Home', parts: [
    { id: '', label: 'Overview', tab: 'overview' },
    { id: 'handoffs', label: 'Handoffs and issues', tab: 'overview' },
  ] },
  { id: 'timetable', label: 'Timetable', parts: [
    { id: '', label: 'Day', tab: 'schedule' },
    { id: 'week', label: 'Next 7 days', tab: 'schedule' },
    { id: 'changes', label: 'Changes', tab: 'schedule' },
    { id: 'moves', label: 'Clash moves', tab: 'schedule' },
    { id: 'checks', label: 'Data checks', tab: 'schedule' },
    // Opened from the button beside the title.
    { id: 'tools', label: 'Bulk tools', tab: 'schedule', button: true },
  ] },
  // `item` pages have one page per student or message, such as "#/students/user_1/notes".
  { id: 'students', label: 'Students', item: { tab: 'users', subs: ['history', 'notes', 'companion'] }, parts: [
    { id: '', label: 'Directory', tab: 'users' },
    { id: 'support', label: 'Needs attention', tab: 'users' },
    { id: 'setup', label: 'Setup', tab: 'users' },
  ] },
  // Items are "f-<feedback id>" or "r-<report id>".
  { id: 'inbox', label: 'Inbox', item: { tab: 'users', subs: [] }, parts: [
    { id: '', label: 'Open', tab: 'users' },
    { id: 'waiting', label: 'Waiting for a reply', tab: 'users' },
    { id: 'reports', label: 'Reports', tab: 'moderation' },
    { id: 'closed', label: 'Closed', tab: 'users' },
    { id: 'all', label: 'All', tab: 'users' },
    { id: 'statuses', label: 'Live statuses', tab: 'moderation' },
  ] },
  { id: 'messages', label: 'Messages', parts: [
    { id: '', label: 'Write', tab: 'broadcast' },
    { id: 'planned', label: 'Planned and sent', tab: 'broadcast' },
    { id: 'flash', label: 'Feedback reminders', tab: 'broadcast' },
    { id: 'delivery', label: 'Delivery checks', tab: 'insights' },
  ] },
  { id: 'app', label: 'App', parts: [
    { id: '', label: 'Features', tab: 'system' },
    { id: 'layout', label: 'Menu and themes', tab: 'system' },
    { id: 'content', label: 'Content', tab: 'broadcast' },
    { id: 'mess', label: 'Mess menu', tab: 'schedule', section: 'menu' },
    { id: 'bidflow', label: 'BidFlow', tab: 'schedule', section: 'bidflow' },
    { id: 'companion', label: 'Companion', tab: 'companion' },
    { id: 'media', label: 'Media', tab: 'database' },
  ] },
  { id: 'reports', label: 'Reports', parts: [
    { id: '', label: 'Usage', tab: 'insights' },
    { id: 'adoption', label: 'Adoption', tab: 'insights' },
    { id: 'attendance', label: 'Attendance and changes', tab: 'insights' },
    { id: 'health', label: 'Health', tab: 'insights' },
    { id: 'activity', label: 'Admin activity', tab: 'moderation' },
    { id: 'records', label: 'Records', tab: 'database' },
  ] },
  { id: 'settings', label: 'Settings', parts: [
    { id: '', label: 'Access', tab: 'system' },
    { id: 'safety', label: 'Maintenance', tab: 'system' },
    { id: 'releases', label: 'Backups and history', tab: 'system' },
    { id: 'term', label: 'New term', tab: 'system' },
  ] },
];

const decode = text => { try { return decodeURIComponent(text); } catch { return text; } };

// Reads "#/timetable/changes" and "#/students/user_1/notes". Anything unknown opens
// the nearest real page.
export function readRoute(hash) {
  const [pageId, partId = '', subId = ''] = String(hash || '').replace(/^#?\/?/, '').split('?')[0].split('/');
  const page = PAGES.find(item => item.id === pageId) || PAGES[0];
  const known = page.parts.find(item => item.id === partId);
  if (!known && partId && page.item) {
    const item = decode(partId);
    const sub = page.item.subs.includes(subId) ? subId : '';
    const tab = page.id === 'inbox' && item.startsWith('r-') ? 'moderation' : page.item.tab;
    return { page, part: { id: ':item', tab }, item, sub, path: itemPath(page.id, item, sub) };
  }
  const part = known || page.parts[0];
  return { page, part, item: '', sub: '', path: part.id ? `${page.id}/${part.id}` : page.id };
}

export const hrefFor = path => `#/${path}`;
export const itemPath = (pageId, item, sub = '') => `${pageId}/${encodeURIComponent(item)}${sub ? `/${sub}` : ''}`;
export const studentPath = (userId, sub) => itemPath('students', userId, sub);

const TAB_PATHS = {
  overview: 'home', broadcast: 'messages', schedule: 'timetable', users: 'students', insights: 'reports',
  moderation: 'inbox/reports', database: 'reports/records', companion: 'app/companion', system: 'settings/releases',
};

// `focus` names the part of a tab that a card wants to open.
const FOCUS_PATHS = {
  'schedule:menu': 'app/mess', 'schedule:bidflow': 'app/bidflow',
  'users:feedback': 'inbox', 'users:support': 'students/support', 'users:inactive': 'students/support',
  'insights:delivery': 'messages/delivery', 'insights:health': 'reports/health', 'insights:cron': 'reports/health',
  'moderation:activity': 'reports/activity', 'moderation:statuses': 'inbox/statuses', 'moderation:moderation': 'inbox/statuses',
  'broadcast:content': 'app/content', 'system:access': 'settings', 'system:expired-roles': 'settings',
  'system:maintenance': 'settings/safety', 'system:features': 'app', 'overview:handoffs': 'home/handoffs',
};

// Where one stored setting is edited, for the search window. Other settings are app features.
const SETTING_PATHS = {
  classOverrides: 'timetable/changes', scheduledAnnouncements: 'messages', announcementTemplates: 'messages', pushTemplates: 'messages', socialFlash: 'messages', quietHours: 'messages', savedAudiences: 'messages',
  scheduledPushes: 'messages/planned', scheduledBroadcasts: 'messages/planned', feedbackFlashes: 'messages/flash',
  quickLinks: 'app/content', whatsNew: 'app/content', updatePrompt: 'app/content', bannedUsers: 'students', greetingPets: 'app/companion',
  maintenanceMode: 'settings/safety', maintenanceSchedule: 'settings/safety', maintenanceWindow: 'settings/safety', dispatchEnabled: 'settings/safety',
};

// Which page to open when a card asks for one of the old tabs.
export function pathForTab(tab, focus) {
  if (tab === 'system' && focus?.startsWith('setting:')) return SETTING_PATHS[focus.slice(8)] || 'app';
  return FOCUS_PATHS[`${tab}:${focus}`] || TAB_PATHS[tab] || 'home';
}
