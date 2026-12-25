import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { PAGES } from './routes.js';

const read = path => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const site = ['./AdminPages.jsx', './AdminShell.jsx', './HomePage.jsx', './TimetablePages.jsx', './StudentsPage.jsx', './StudentPage.jsx', './InboxPage.jsx', './StatusesPage.jsx', './MessagesPage.jsx', './PlannedPage.jsx', './FlashPage.jsx', './DeliveryPage.jsx', './AppPages.jsx', './AccessPage.jsx', './ReportsPages.jsx', './SettingsPages.jsx'].map(read).join('\n');
// Cards that got a new design, and what shows their features now.
const REDESIGNED = {
  OverviewSummary: 'HomePage', NextActions: 'HomePage', QuickOperations: 'HomePage', ScheduledActivity: 'HomePage', RecentActivity: 'HomePage',
  ScheduleCommandCentre: 'TimetableDay', ClassEditorWindow: 'TimetableDay', ScheduleImpactCard: 'WeekPage', ConflictsCard: 'ChecksPage',
  ScheduleOperations: 'ToolsPage', ChangeDock: 'PublishBar', PublishFooter: 'PublishFoot',
  StudentsSummary: 'StudentsPage', StudentDirectory: 'StudentsPage', SupportQueueCard: 'AttentionPage', InactiveStudents: 'AttentionPage', ShareCodes: 'AttentionPage',
  OnboardingFunnel: 'SetupPage', EnrollmentStats: 'SetupPage', StudentWindow: 'StudentPage', ViewAsWindow: 'StudentPage',
  BroadcastDeck: 'MessagesPage', BroadcastStudio: 'MessagesPage', MissionControl: 'PlannedPage', AnnouncementsCard: 'PlannedPage', AllAnnouncementsWindow: 'PlannedPage',
  FeedbackFlashCard: 'FlashPage', NotificationDiagnosticsCard: 'DeliveryPage', PushSubscriptionsCard: 'DeliveryPage',
  FeatureSwitches: 'FeaturesPage', Experiments: 'FeaturesPage', ReleaseControls: 'FeaturesPage', ContentHub: 'ContentPage',
  AdminRolesCard: 'AccessPage', SignInLog: 'AccessPage', HealthAlerts: 'AccessPage',
  UsageOverview: 'UsagePage', OperationsBrief: 'UsagePage', WeeklyPresence: 'UsagePage', ActiveUserTiers: 'UsagePage', PeakHours: 'UsagePage',
  AdoptionTrendsCard: 'AdoptionPage', FeatureAdoption: 'AdoptionPage', RegistroSyncCard: 'AdoptionPage', FlagAdoption: 'AdoptionPage', AttendanceCards: 'AttendancePage',
  ServiceHealth: 'HealthPage', SelfTest: 'HealthPage', ApiHealth: 'HealthPage', ErrorMonitoring: 'HealthPage', SyncLog: 'HealthPage', AuditTrail: 'ActivityPage', AdminActivityCard: 'ActivityPage',
  MaintenanceCard: 'MaintenancePage', DangerZone: 'MaintenancePage', TimeMachine: 'MaintenancePage',
  SystemConsole: 'ReleasesPage', ScheduledPublicationsCard: 'ReleasesPage', ConfigHistoryCard: 'ReleasesPage', BackupCard: 'ReleasesPage', ConfigDriftCard: 'ReleasesPage', SnapshotCard: 'ReleasesPage',
  FeedbackTriageCard: 'InboxPage', ResponseTrackingCard: 'InboxPage', ReportedContent: 'InboxPage', StatusModeration: 'StatusesPage',
};
const usedIn = (text, name) => new RegExp(`(<|[[,] ?)${name}\\b`).test(text.replace(/^import[\s\S]*?;$/gm, ''));

// Owner's rule: no admin feature may be lost. A card added to the current admin
// must also get a place on the admin site.
it('shows every admin card and window somewhere on the admin site', () => {
  const dir = '../components/admin/';
  const cards = readdirSync(fileURLToPath(new URL(dir, import.meta.url))).filter(file => /(Cards|ShellParts)\.jsx$/.test(file))
    .flatMap(file => [...read(dir + file).matchAll(/^export function (\w+)/gm)].map(match => match[1]));
  expect(cards.length).toBeGreaterThan(75);
  // LegacyDatabaseExplorer is switched off in the current admin too.
  const off = ['LegacyDatabaseExplorer'];
  const shown = name => usedIn(site, REDESIGNED[name] || name) || new RegExp(`: ${REDESIGNED[name]},`).test(site);
  expect(cards.filter(name => !off.includes(name) && !shown(name))).toEqual([]);
});

it('gives every page something to show', () => {
  const pages = read('./AdminPages.jsx');
  for (const page of PAGES) for (const part of page.parts) {
    const path = part.id ? `'${page.id}/${part.id}'` : page.id;
    expect([`\n  ${path}: [[`, `\n  ${path}: `].some(text => pages.includes(text)), path).toBe(true);
  }
});
