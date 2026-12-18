import { Children } from 'react';
import { useAppControls } from '../../lib/appControls.js';
import { navVisible, navLabel } from '../../lib/navigationControls.js';
import {
  BookOpen, ChevronRight, CircleHelp, Download, LogOut, MessageSquare,
  Settings2, Shield, SlidersHorizontal,
} from "lucide-react";
import { mobileV2Groups, badgeLabel } from '../../lib/navItems.js';

function MoreRow({ navId, Icon, label, detail, badge, tag, danger = false, onClick }) {
  const { payload } = useAppControls();
  if (navId && !navVisible(navId, payload.navigation)) return null;
  label = navLabel(navId, label, payload.navigation);
  return (
    <button type="button" className={`mobile-v2-more-row${danger ? " is-danger" : ""}`} onClick={onClick}>
      <span className="mobile-v2-more-row-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="mobile-v2-more-row-copy">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      {tag && <span className="beta-badge">{tag}</span>}
      {badge > 0 && <span className="mobile-v2-more-badge">{badge > 99 ? "99+" : badge}<span className="sr-only"> unread</span></span>}
      {!danger && <ChevronRight size={15} className="mobile-v2-more-chevron" aria-hidden="true" />}
    </button>
  );
}

function MoreSection({ title, children }) {
  const { payload } = useAppControls();
  const order = payload.navigation.order;
  const sorted = Children.toArray(children).sort((a, b) => {
    const ai = order.indexOf(a.props.navId), bi = order.indexOf(b.props.navId);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
  return <section className="mobile-v2-more-section"><h2>{title}</h2><div>{sorted}</div></section>;
}

export default function MobileV2MorePage({
  user,
  navCounts = {},
  enableFriends,
  enableCompanion,
  wrappedActive,
  showAdmin,
  showBadge,
  onNavigate,
  onOpenMess,
  onOpenCalendar,
  onFilter,
  onEditSetup,
  onWhatsNew,
  onFeedback,
  onOpenGuide,
  onSignOut,
  batchLabel = "PGP2 · 2025–27",
  onWelcome,
  onSwitchWorkspace,
}) {
  const { payload } = useAppControls();
  const groups = mobileV2Groups({ enableFriends, companionEnabled: enableCompanion, wrappedActive }, payload.navigation);
  const initials = `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}` || "S";

  return (
    <div className="mobile-v2-more-page" aria-label="More">
      <section className="mobile-v2-profile-card">
        {user?.imageUrl
          ? <img src={user.imageUrl} alt="" className="mobile-v2-profile-avatar" />
          : <span className="mobile-v2-profile-initials">{initials}</span>}
        <div className="mobile-v2-profile-info">
          <strong className="mobile-v2-profile-name">{user?.fullName || user?.firstName || "Student"}</strong>
          <span className="mobile-v2-profile-email">{user?.primaryEmailAddress?.emailAddress || "—"}</span>
          <span className="mobile-v2-profile-batch">{batchLabel}</span>
        </div>
      </section>

      {groups.map(group => (
        <MoreSection key={group.id} title={group.label}>
          {group.items.map(item => (
            <MoreRow
              key={item.id}
              navId={item.id}
              Icon={item.icon}
              label={item.label}
              detail={item.detail}
              badge={item.count ? navCounts[item.count] || 0 : 0}
              tag={badgeLabel(item, showBadge)}
              onClick={() => item.action === "openMessMenu" ? onOpenMess() : onNavigate(item.view)}
            />
          ))}
        </MoreSection>
      ))}

      {onOpenCalendar && <MoreSection title="Export">
        <MoreRow Icon={Download} label="Add to calendar" detail="Export classes and exams" onClick={onOpenCalendar} />
      </MoreSection>}

      <MoreSection title="Settings">
        <MoreRow Icon={SlidersHorizontal} label="Filter subjects" detail="Choose what appears" onClick={onFilter} />
        {onEditSetup && <MoreRow Icon={Settings2} label="Edit setup" detail="Courses and sections" onClick={onEditSetup} />}
        {showAdmin && <MoreRow navId="admin" Icon={Shield} label="Admin tools" detail="Manage TermFlow" onClick={() => onNavigate("admin")}  />}
      </MoreSection>

      <MoreSection title="Support">
        <MoreRow Icon={BookOpen} label="What's New" onClick={onWhatsNew} />
        <MoreRow Icon={MessageSquare} label="Submit feedback" onClick={onFeedback} />
        <MoreRow Icon={CircleHelp} label="App guide" onClick={onOpenGuide} />
      </MoreSection>

      <MoreSection title="Account">
        {onWelcome && <MoreRow Icon={BookOpen} label="Welcome page" onClick={onWelcome} />}
        {onSwitchWorkspace && <MoreRow Icon={Settings2} label="Switch workspace" onClick={onSwitchWorkspace} />}
        <MoreRow Icon={LogOut} label="Sign out" danger onClick={onSignOut} />
      </MoreSection>
    </div>
  );
}
