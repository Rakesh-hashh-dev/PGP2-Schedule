// What each page of the admin site shows. Cards come from src/components/admin, so the
// current admin and this site run the same code until a page gets its own design.
import { ActiveOverrides } from '../components/admin/TimetableCards.jsx';
import HomePage, { HandoffsPage } from './HomePage.jsx';
import TimetableDay from './TimetableDay.jsx';
import { ChecksPage, ClashMovesPage, ToolsPage, WeekPage } from './TimetablePages.jsx';
import { AttentionPage, SetupPage, StudentsPage } from './StudentsPage.jsx';
import StudentPage from './StudentPage.jsx';
import InboxPage from './InboxPage.jsx';
import StatusesPage from './StatusesPage.jsx';
import MessagesPage from './MessagesPage.jsx';
import PlannedPage from './PlannedPage.jsx';
import FlashPage from './FlashPage.jsx';
import DeliveryPage from './DeliveryPage.jsx';
import { BidFlowPage, CompanionPage, ContentPage, FeaturesPage, LayoutPage, MediaPage, MessPage } from './AppPages.jsx';
import AccessPage from './AccessPage.jsx';
import { ActivityPage, AdoptionPage, AttendancePage, HealthPage, RecordsPage, UsagePage } from './ReportsPages.jsx';
import { MaintenancePage, ReleasesPage, TermPage } from './SettingsPages.jsx';

function ClassChanges({ admin }) {
  const { flags } = admin;
  return Object.keys(flags.classOverrides || {}).length
    ? <ActiveOverrides admin={admin} />
    : <p className="as-empty">No class changes right now. Cancelled or moved classes will be listed here.</p>;
}

// Pages with their own design. The rest still show the current admin's cards.
const PAGE_VIEWS = {
  home: HomePage,
  'home/handoffs': HandoffsPage,
  timetable: TimetableDay,
  'timetable/week': WeekPage,
  'timetable/moves': ClashMovesPage,
  'timetable/checks': ChecksPage,
  'timetable/tools': ToolsPage,
  students: StudentsPage,
  'students/support': AttentionPage,
  'students/setup': SetupPage,
  'students/:item': StudentPage,
  // One component for the whole inbox, so the list stays put while messages open.
  inbox: InboxPage,
  'inbox/waiting': InboxPage,
  'inbox/reports': InboxPage,
  'inbox/closed': InboxPage,
  'inbox/all': InboxPage,
  'inbox/:item': InboxPage,
  'inbox/statuses': StatusesPage,
  messages: MessagesPage,
  'messages/planned': PlannedPage,
  'messages/flash': FlashPage,
  'messages/delivery': DeliveryPage,
  app: FeaturesPage,
  'app/layout': LayoutPage,
  'app/content': ContentPage,
  'app/mess': MessPage,
  'app/bidflow': BidFlowPage,
  'app/companion': CompanionPage,
  'app/media': MediaPage,
  reports: UsagePage,
  'reports/adoption': AdoptionPage,
  'reports/attendance': AttendancePage,
  'reports/health': HealthPage,
  'reports/activity': ActivityPage,
  'reports/records': RecordsPage,
  settings: AccessPage,
  'settings/safety': MaintenancePage,
  'settings/releases': ReleasesPage,
  'settings/term': TermPage,
};

// Each group keeps the layout of the old tab its cards came from.
const PAGE_GROUPS = {
  'timetable/changes': [['schedule', [ClassChanges]]],
};

export default function AdminPages({ admin, site, path }) {
  const View = PAGE_VIEWS[path];
  if (View) return <View admin={admin} site={site} />;
  return PAGE_GROUPS[path].map(([tab, cards, section = 'class'], index) => (
    <div className="admin-masonry" data-active-tab={tab} data-schedule-section={section} key={`${path}:${index}`}>
      {cards.map((Card, order) => <Card admin={admin} key={order} />)}
    </div>
  ));
}
