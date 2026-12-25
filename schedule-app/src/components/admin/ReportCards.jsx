// Reports: usage, health, logs and the audit trail.
// `admin` is the shared state and actions from useAdminWorkspace.
import { hasAdminCapability } from '../../lib/adminCapabilities.js';
import {
  Users, Flag, Save, Trash2, ShieldAlert, Check, Search, RefreshCw, AlertTriangle, CalendarDays, Terminal, Clock,
  Database, FileText, X, BellRing, BarChart2, Shield, Copy, Activity, ChevronRight, Download, Filter, Eye, ListFilter,
} from 'lucide-react';
import { logAdminAction } from '../../lib/adminAudit.js';
import { isPushCronStale, pushCronIssues } from '../../lib/pushCronHealth.js';
import { LEGEND } from '../../data/schedule.js';
import ActiveUsersTodayPanel from '../ActiveUsersTodayPanel.jsx';
import { DATABASE_TABLES, FEATURE_FLAGS, LEGACY_DATABASE_EXPLORER, LOAD_NOW } from './adminShared.js';
import { AdminModal, AdminNotificationDiagnostics, AdoptionTrends, AttendanceRisk, ChangeTimeline } from './adminParts.jsx';

export function WeeklyPresence({ admin }) {
  const {
    allUsers, flags, ghostUsers, presenceActivityDays, presenceHistoryAvailable, presencePeakDay,
    presenceSeenThisWeek, setActiveTab, setSelectedUser, setWeeklyPresenceDay, setWeeklyPresenceHourFilter,
    setWeeklyPresenceSort, statsLoading, totalUsers, weeklyPresence, weeklyPresenceDay, weeklyPresenceHourFilter,
    weeklyPresenceSort,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights weekly-presence-workspace" style={{ gridColumn: "1 / -1" }}>
      <div className="presence-head">
        <div><span className="insights-eyebrow"><Users size={13} /> Cohort heartbeat</span><h2>Weekly Presence</h2><p>Durable daily activity in IST. A student stays counted on every day they opened TermFlow.</p></div>
        <div className="presence-head-actions">
          {weeklyPresenceDay !== null && <button className="admin-btn outline" onClick={() => { setWeeklyPresenceDay(null); setWeeklyPresenceHourFilter(null); }}><X size={13} /> Back to week</button>}
          <button className="admin-btn outline" onClick={() => {
            const rows = [["Day", "Date", "Name", "First seen (IST)", "Last seen (IST)", "Heartbeat check-ins", "Active hours", "Section"]];
            weeklyPresence.forEach(day => day.users.forEach(u => rows.push([
              day.label,
              day.isoDate,
              u.name,
              new Date(u.firstSeenTs).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }),
              new Date(u.seenTs).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }),
              u.heartbeatCount,
              u.hours.map(hour => `${String(hour).padStart(2, "0")}:00`).join(";"),
              u.section,
            ])));
            const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, "'")}"`).join(",")).join("\n");
            const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
            a.download = `weekly-presence-${new Date().toISOString().split("T")[0]}.csv`; a.click();
          }}><Download size={13} /> Export CSV</button>
        </div>
      </div>
    
      <div className="presence-kpis">
        <div><span>Unique users · 7d</span><strong>{presenceSeenThisWeek}</strong><small>{typeof totalUsers === "number" && totalUsers ? `${Math.round((presenceSeenThisWeek / totalUsers) * 100)}% reach · ${presenceActivityDays} user-days` : `${presenceActivityDays} user-days`}</small></div>
        <div><span>Active today</span><strong>{weeklyPresence[6]?.users.length || 0}</strong><small>12:00 AM–11:59 PM IST</small></div>
        <div><span>Busiest day</span><strong>{presencePeakDay?.users.length ? presencePeakDay.label : "—"}</strong><small>{presencePeakDay?.users.length || 0} student{presencePeakDay?.users.length === 1 ? "" : "s"} seen</small></div>
        <div className={ghostUsers.length ? "is-risk" : ""}><span>Inactive 7d+</span><strong>{ghostUsers.length}</strong><small>{ghostUsers.length ? "retention follow-up" : "no known risk"}</small></div>
      </div>
    
      {ghostUsers.length > 0 && <div className="presence-risk"><span><AlertTriangle size={16} /></span><div><strong>{ghostUsers.length} user{ghostUsers.length === 1 ? "" : "s"} haven&apos;t been seen in over seven days</strong><small>{ghostUsers.slice(0, 3).map(u => u.name).join(", ")}{ghostUsers.length > 3 ? ` and ${ghostUsers.length - 3} more` : ""}</small></div><button type="button" className="admin-btn outline" onClick={() => { setActiveTab("users", "support"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Review users <ChevronRight size={14} /></button></div>}
    
      {statsLoading ? <div className="presence-loading"><RefreshCw size={20} className="spin-icon" /><strong>Loading presence data</strong><span>Reading the latest available heartbeats…</span></div> : weeklyPresenceDay === null ? (
        <div className="presence-week-view">
          <div className="presence-week-head"><div><span>Seven-day distribution</span><strong>Select a day for details</strong></div><span className="presence-legend"><i /> Schedule override</span></div>
          <div className="presence-day-grid">
            {weeklyPresence.map((day, i) => {
              const maxDay = Math.max(...weeklyPresence.map(item => item.users.length), 1);
              const isToday = i === 6;
              const hasOverride = Object.keys(flags.classOverrides || {}).includes(day.isoDate);
              const secCounts = {};
              day.users.forEach(u => { secCounts[u.section] = (secCounts[u.section] || 0) + 1; });
              const topSec = Object.entries(secCounts).filter(([section]) => section !== "—").sort((a, b) => b[1] - a[1])[0]?.[0];
              return <button type="button" key={day.isoDate} className={`presence-day ${isToday ? "is-today" : ""}`} onClick={() => { setWeeklyPresenceDay(i); setWeeklyPresenceHourFilter(null); }} aria-label={`${day.label} ${day.date}, ${day.users.length} students seen`}>
                <div className="presence-day-title"><span>{day.label}</span>{hasOverride && <i title="Has class overrides" />}</div>
                <small>{day.date}</small>
                <div className="presence-day-chart"><i style={{ height: day.users.length === 0 ? 4 : `${Math.max(8, Math.round((day.users.length / maxDay) * 88))}px` }} /></div>
                <strong>{day.users.length}</strong>
                <span className="presence-day-foot">{topSec ? `Section ${topSec} leads` : day.users.length ? "No section signal" : "No activity"}</span>
              </button>;
            })}
          </div>
          <p className="presence-method-note"><Activity size={13} /> {presenceHistoryAvailable ? "Daily counts are stored permanently and no longer shrink when a student returns on a later day. History before this rollout is limited to each profile’s last available heartbeat." : "Durable history is not deployed yet, so this is the legacy latest-heartbeat snapshot and older bars can still shrink."}</p>
        </div>
      ) : (() => {
        const day = weeklyPresence[weeklyPresenceDay];
        const maxHour = Math.max(...day.hourBuckets, 1);
        const filtered = weeklyPresenceHourFilter !== null ? day.users.filter(u => u.hours.includes(weeklyPresenceHourFilter)) : day.users;
        const sorted = [...filtered].sort((a, b) => weeklyPresenceSort === "name" ? a.name.localeCompare(b.name) : b.seenTs - a.seenTs);
        const secCounts = {};
        day.users.forEach(u => { secCounts[u.section] = (secCounts[u.section] || 0) + 1; });
        return <div className="presence-day-view">
          <div className="presence-detail-head"><div><span>Selected day · IST</span><h3>{day.label} · {day.date}</h3><small>{day.users.length} unique student{day.users.length === 1 ? "" : "s"} active from 12:00 AM to 11:59 PM</small></div><div className="presence-section-chips">{Object.entries(secCounts).filter(([section]) => section !== "—").sort((a, b) => b[1] - a[1]).map(([section, count]) => <span key={section}>Sec {section} <strong>{count}</strong></span>)}</div><div className="presence-sort" role="group" aria-label="Sort presence list"><button type="button" className={weeklyPresenceSort === "time" ? "active" : ""} onClick={() => setWeeklyPresenceSort("time")}>Recent first</button><button type="button" className={weeklyPresenceSort === "name" ? "active" : ""} onClick={() => setWeeklyPresenceSort("name")}>Name</button></div></div>
          <div className="presence-hour-panel">
            <div className="presence-hour-head"><div><span>Unique users by hour · IST</span><strong>{weeklyPresenceHourFilter !== null ? `${weeklyPresenceHourFilter}:00–${weeklyPresenceHourFilter}:59` : "All hours"}</strong></div>{weeklyPresenceHourFilter !== null && <button type="button" onClick={() => setWeeklyPresenceHourFilter(null)}>Clear hour</button>}</div>
            <div className="presence-hour-chart">{day.hourBuckets.map((count, hour) => { const isSelected = weeklyPresenceHourFilter === hour; const intensity = count === 0 ? 0 : Math.max(.14, count / maxHour); return <button type="button" key={hour} className={isSelected ? "active" : ""} disabled={count === 0} title={`${hour}:00 — ${count} student${count === 1 ? "" : "s"}`} onClick={() => setWeeklyPresenceHourFilter(isSelected ? null : hour)} aria-label={`Filter to ${hour}:00, ${count} students`}><i style={{ height: count === 0 ? 5 : `${Math.max(10, Math.round(intensity * 44))}px`, opacity: count === 0 ? .25 : Math.max(.35, intensity) }} /></button>; })}</div>
            <div className="presence-hour-axis">{["12am", "3am", "6am", "9am", "12pm", "3pm", "6pm", "9pm", "11pm"].map(label => <span key={label}>{label}</span>)}</div>
          </div>
          <div className="presence-user-list admin-scroll-hide">
            {sorted.length === 0 ? <div className="presence-list-empty"><Search size={18} /><strong>No activity in this hour</strong><button type="button" onClick={() => setWeeklyPresenceHourFilter(null)}>Show the full day</button></div> : sorted.map((u, index) => {
              const initials = u.name.split(" ").filter(Boolean).map(word => word[0]).join("").slice(0, 2).toUpperCase();
              const targetUser = allUsers.find(profile => profile.user_id === u.userId) || null;
              return <article key={u.userId + index} className="presence-user-row" role="button" tabIndex={0} onClick={() => setSelectedUser(targetUser)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedUser(targetUser); } }}>
                <span className="presence-avatar">{initials}</span>
                <div className="presence-user-copy"><strong>{u.name}</strong><span>{u.isNew && <i className="is-new">New</i>}{u.section !== "—" && <i>Section {u.section}</i>}</span></div>
                <div className="presence-user-time"><strong>Last {new Date(u.seenTs).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</strong><span>First {new Date(u.firstSeenTs).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} · {u.heartbeatCount} check-in{u.heartbeatCount === 1 ? "" : "s"}</span></div>
                <button type="button" className="admin-btn outline" onClick={event => { event.stopPropagation(); setSelectedUser(targetUser); }}><Eye size={14} /> Inspect</button>
              </article>;
            })}
          </div>
        </div>;
      })()}
    </section>
  );
}

export function UsageOverview({ admin }) {
  const { activityChartData, insightsSessions, peakHour, skipStats, statsLoading } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-overview" style={{ gridColumn: "1 / -1" }}>
       <div className="insights-hero">
         <div><span className="insights-eyebrow"><BarChart2 size={13} /> Behaviour signal</span><h2>Usage overview</h2><p>A quick read on engagement, attendance friction, and when students rely on TermFlow.</p></div>
         <div className="insights-hero-total"><span>Seven-day activity</span><strong>{insightsSessions}</strong><small>recorded user sessions</small></div>
       </div>
       <div className="insights-overview-grid">
    
          {/* 7-Day Active Users — real last_seen_at buckets */}
          <div className="insight-panel insight-panel--activity">
             <div className="insight-panel-head"><div><span className="insight-panel-label">Daily activity</span><strong>Last seven days</strong></div><Activity size={16} /></div>
             {(() => {
                const maxVal = Math.max(...activityChartData, 1);
                const dayLabels = Array.from({ length: 7 }, (_, i) => {
                  const d = new Date(LOAD_NOW - (6 - i) * 86400000);
                  return d.toLocaleDateString("en-IN", { weekday: "short" });
                });
                return (
                  <>
                    <div className="insights-bar-chart" aria-label="Active users for the last seven days">
                      {activityChartData.map((v, i) => (
                        <div key={i} className="insights-bar-slot"><span>{v}</span><i className={i === 6 ? "is-today" : ""} title={`${v} users`} style={{ height: `${Math.max(4, (v / maxVal) * 100)}%` }} /></div>
                      ))}
                    </div>
                    <div className="insights-bar-labels">
                      {dayLabels.map((label, i) => <span key={i} className={i === 6 ? "is-today" : ""}>{label}</span>)}
                    </div>
                    <div className="insight-panel-foot">
                      <span>Today <strong>{activityChartData[6] || 0}</strong></span><span>7-day total <strong>{activityChartData.reduce((a, b) => a + b, 0)}</strong></span>
                    </div>
                  </>
                );
             })()}
          </div>
    
          {/* Most-Skipped Classes — from attendance table */}
          <div className="insight-panel insight-panel--attendance">
             <div className="insight-panel-head"><div><span className="insight-panel-label">Attendance watchlist</span><strong>Most recorded absences</strong></div><AlertTriangle size={16} /></div>
             <div className="insights-watchlist">
                {skipStats.length === 0 ? (
                   <div className="insights-mini-empty">No absence data yet.</div>
                ) : skipStats.map(([code, count]) => {
                   const maxSkip = skipStats[0][1];
                   return (
                     <div className="insights-watch-row" key={code}>
                       <div><strong>{code}</strong><span>{count} absence{Number(count) === 1 ? "" : "s"}</span></div>
                       <div className="insights-watch-track"><i style={{ width: `${Math.round((count / maxSkip) * 100)}%` }} /></div>
                     </div>
                   );
                })}
             </div>
          </div>
    
          {/* Peak Hour — computed from last_seen_at timestamps */}
          <div className="insight-panel insight-panel--peak">
             <span className="insights-peak-icon"><Clock size={20} /></span>
             <span className="insight-panel-label">Peak usage · IST</span>
             <strong>
               {peakHour !== null ? `${peakHour % 12 || 12}:00 ${peakHour < 12 ? "AM" : "PM"}` : "—"}
             </strong>
             <small>{statsLoading ? "Refreshing signal…" : "Based on recent heartbeats"}</small>
          </div>
       </div>
    </section>
  );
}

export function OperationsBrief({ admin }) {
  const {
    activeTiers, fetchDashboardData, insightIssues, insightsAbsences, insightsPushReadiness, insightsWeeklyReach,
    pushSubCount, setActiveTab, skipStats, statsLoading, totalUsers,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-brief" style={{ gridColumn: "1 / -1" }}>
      <div className="insights-section-head">
        <div>
          <span className="insights-eyebrow"><Activity size={13} /> Start here</span>
          <h2>Operations brief</h2>
          <p className="admin-subtext">The few signals worth acting on now, separated from the full reporting detail below.</p>
        </div>
        <button type="button" className="admin-btn outline insights-refresh" onClick={fetchDashboardData} disabled={statsLoading}>
          <RefreshCw size={14} className={statsLoading ? "spin-icon" : ""} /> {statsLoading ? "Refreshing…" : "Refresh signals"}
        </button>
      </div>
      <div className="insights-brief-grid">
        <div className="insights-scorecard">
          <div className="insights-scorecard-head"><span>Weekly reach</span><Activity size={15} /></div>
          <strong>{insightsWeeklyReach}%</strong>
          <small>{activeTiers.wau} of {typeof totalUsers === "number" ? totalUsers : "—"} students seen in the last 7 days</small>
          <div className="insights-progress"><i style={{ width: `${Math.min(100, insightsWeeklyReach)}%` }} /></div>
        </div>
        <div className="insights-scorecard">
          <div className="insights-scorecard-head"><span>Push readiness</span><BellRing size={15} /></div>
          <strong>{insightsPushReadiness}%</strong>
          <small>{pushSubCount} subscribed device{Number(pushSubCount) === 1 ? "" : "s"} available for urgent updates</small>
          <div className="insights-progress is-blue"><i style={{ width: `${Math.min(100, insightsPushReadiness)}%` }} /></div>
        </div>
        <div className="insights-scorecard">
          <div className="insights-scorecard-head"><span>Attendance watch</span><AlertTriangle size={15} /></div>
          <strong>{insightsAbsences}</strong>
          <small>recorded absences across the top {skipStats.length || 0} course{skipStats.length === 1 ? "" : "s"}</small>
          <div className="insights-scorecard-foot">{skipStats[0]?.[0] ? `${skipStats[0][0]} currently leads the watchlist` : "No absence signal yet"}</div>
        </div>
      </div>
      <div className="insights-attention" aria-live="polite">
        <div className="insights-attention-head"><strong>Attention queue</strong><span>{insightIssues.length ? `${insightIssues.length} item${insightIssues.length === 1 ? "" : "s"}` : "Clear"}</span></div>
        {insightIssues.length ? insightIssues.map(issue => <div className={`insights-attention-row is-${issue.tone}`} key={issue.id}>
          <span className="insights-attention-dot" aria-hidden="true" />
          <div><strong>{issue.title}</strong><small>{issue.detail}</small></div>
          <button type="button" className="admin-btn outline" onClick={() => { setActiveTab(issue.tab, issue.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{issue.action}<ChevronRight size={14} /></button>
        </div>) : <div className="insights-clear-state"><Check size={17} /> Nothing requiring immediate action from the available signals.</div>}
      </div>
    </section>
  );
}

export function AdoptionTrendsCard({ admin }) {
  const { allUsers, featureUsageTrend, featureUsageUnavailable, presenceHistory, presenceHistoryAvailable } = admin;
  return (
    <AdoptionTrends history={presenceHistory} users={allUsers} historyAvailable={presenceHistoryAvailable} features={featureUsageTrend} featuresUnavailable={featureUsageUnavailable} />
  );
}

export function AttendanceCards({ admin }) {
  const {
    attendanceCoverage, attendanceCoverageUnavailable, attendanceRisk, attendanceRiskUnavailable, auditLogs,
    goToAdminTab, setLiveEditorDate, setSearchQuery, setUserCourseFilter, setUserSectionFilter,
    setUserStatusFilter,
  } = admin;
  return (
    <div className="admin-grid-2 admin-span-all admin-g-insights aw-insights-pair" style={{ gridColumn: "1 / -1" }}>
      <AttendanceRisk compact rows={attendanceRisk} unavailable={attendanceRiskUnavailable} coverageRows={attendanceCoverage} coverageUnavailable={attendanceCoverageUnavailable} onNavigate={row => { setSearchQuery(""); setUserStatusFilter("all"); setUserCourseFilter(row.code); setUserSectionFilter(["A", "B"].includes(row.section) ? row.section : "All"); goToAdminTab("users"); }} />
      <ChangeTimeline compact logs={auditLogs} onNavigate={item => { if (item.area === "schedule" && /^\d{4}-\d{2}-\d{2}$/.test(item.object)) setLiveEditorDate(item.object); goToAdminTab(item.area); }} />
    </div>
  );
}

export function ActiveUserTiers({ admin }) {
  const { activeTiers, statsLoading, totalUsers } = admin;
  return (
    <section className="admin-card admin-g-insights insights-metric-card insights-engagement-card">
      <div className="insights-card-head"><span><BarChart2 size={17} /></span><div><h2>Active users</h2><p>Unique students by rolling window</p></div></div>
      <div className="insights-tier-grid">
        {[["DAU", activeTiers.dau, "last 24h"], ["WAU", activeTiers.wau, "last 7 days"], ["MAU", activeTiers.mau, "last 30 days"]].map(([label, val, sub]) => (
          <div key={label}>
            <span>{label}</span><strong>{statsLoading ? "…" : val}</strong><small>{sub}</small>
          </div>
        ))}
      </div>
      {typeof totalUsers === "number" && totalUsers > 0 && (
        <div className="insights-ratio-row"><div><span>Stickiness</span><strong>{activeTiers.mau ? Math.round((activeTiers.dau / activeTiers.mau) * 100) : 0}%</strong><small>DAU / MAU</small></div><div><span>Monthly reach</span><strong>{Math.round((activeTiers.mau / totalUsers) * 100)}%</strong><small>of {totalUsers} profiles</small></div></div>
      )}
    </section>
  );
}

export function FeatureAdoption({ admin }) {
  const { flags, friendPingsCount, insightsEnabledFeatures, insightsPushReadiness, pushSubCount, shareCodes } = admin;
  return (
    <section className="admin-card admin-g-insights insights-metric-card insights-adoption-card">
      <div className="insights-card-head"><span><Flag size={17} /></span><div><h2>Feature adoption</h2><p>Live usage and availability signals</p></div><strong className="insights-enabled-count">{insightsEnabledFeatures}/{FEATURE_FLAGS.length} on</strong></div>
      <div className="insights-adoption-grid">
        <div><span>Push enabled</span><strong>{insightsPushReadiness}%</strong><small>{pushSubCount} devices</small></div>
        <div><span>Share codes</span><strong>{shareCodes.length}</strong><small>active links</small></div>
        <div><span>Friend pings</span><strong>{friendPingsCount}</strong><small>pending</small></div>
      </div>
      <div className="insights-feature-list">
        {FEATURE_FLAGS.map(feature => <span key={feature.key} className={flags[feature.key] !== false ? "is-on" : "is-off"}><i />{feature.label}<small>{flags[feature.key] !== false ? "On" : "Off"}</small></span>)}
      </div>
    </section>
  );
}

export function PushSubscriptionsCard({ admin }) {
  const { allUsers, pushTokenCount } = admin;
  return (
    <section className="admin-card admin-g-insights insights-metric-card insights-push-card">
      <div className="insights-card-head">
        <span><BellRing size={17} /></span>
        <div><h2>Push subscriptions</h2><p>Live token count from Supabase</p></div>
      </div>
      <div className="insights-push-metric">
        <strong>{pushTokenCount ?? "—"}</strong>
        <small>{`of ${allUsers.length} users`}</small>
      </div>
    </section>
  );
}

export function RegistroSyncCard({ admin }) {
  const { allUsers, effectiveRegistroCount } = admin;
  return (
    <section className="admin-card admin-g-insights insights-metric-card insights-registro-card">
      <div className="insights-card-head">
        <span><RefreshCw size={17} color="var(--violet)" /></span>
        <div><h2>Registro sync</h2><p>Cohort adoption</p></div>
      </div>
      <div className="insights-push-metric">
        <strong>
          {effectiveRegistroCount != null && allUsers.length
            ? `${Math.round((effectiveRegistroCount / allUsers.length) * 100)}%`
            : "—"}
        </strong>
        <small>{`${effectiveRegistroCount ?? 0} of ${allUsers.length} students synced`}</small>
      </div>
    </section>
  );
}

export function PeakHours({ admin }) {
  const { peakHeatmap, peakHeatmapData } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-heatmap-card" style={{ gridColumn: "1 / -1" }}>
      <div className="insights-card-head">
        <span><Activity size={17} color="var(--violet)" /></span>
        <div>
          <h2>Peak usage hours</h2>
          <p>Last 30 days · IST (hourly activity intensity)</p>
        </div>
      </div>
      {peakHeatmap ? (
        <div className="insights-heatmap-grid">
          <div className="heatmap-row heatmap-header-row">
            <span className="heatmap-label" />
            {Array.from({ length: 24 }, (_, hi) => (
              <span key={hi} className="heatmap-hour-label">{hi}</span>
            ))}
          </div>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, di) => (
            <div key={day} className="heatmap-row">
              <span className="heatmap-label">{day}</span>
              {Array.from({ length: 24 }, (_, hi) => {
                const val = peakHeatmap?.[di]?.[hi] ?? 0;
                const max = Math.max(1, ...(peakHeatmap ? peakHeatmap.flat() : [1]));
                const intensity = val > 0 ? Math.max(1, Math.min(5, Math.round((val / max) * 5))) : 0;
                return (
                  <div
                    key={hi}
                    className={`heatmap-cell intensity-${intensity}`}
                    title={`${day} ${hi}:00 — ${val} check-ins`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <p className="admin-subtext admin-empty-hint">{peakHeatmapData === null ? "Loading…" : peakHeatmapData === false ? "Usage hours are unavailable." : "No activity recorded in the last 30 days."}</p>
      )}
    </section>
  );
}

export function FlagAdoption({ admin }) {
  const { flagAdoptionRows } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-flag-adoption" style={{ gridColumn: "1 / -1" }}>
      <div className="insights-card-head">
        <span><Flag size={17} color="var(--violet)" /></span>
        <div>
          <h2>Feature flag adoption</h2>
          <p>Usage events in the last 30 days per feature. Zero events on an enabled flag may mean it's unused.</p>
        </div>
      </div>
      <div className="flag-adoption-table">
        <div className="flag-adoption-header">
          <span>Feature</span>
          <span>Key</span>
          <span>Status</span>
          <span style={{ textAlign: "right" }}>Usage</span>
        </div>
        {flagAdoptionRows.map(row => (
          <div
            key={row.key}
            className={`flag-adoption-row ${!row.enabled ? "is-off" : ""} ${row.enabled && row.usageCount === 0 ? "is-zero" : ""}`}
          >
            <span className="flag-adoption-label">{row.label}</span>
            <code className="flag-adoption-key">{row.key}</code>
            <span className={`flag-adoption-toggle ${row.enabled ? "is-on" : "is-off"}`}>
              {row.enabled ? "ON" : "OFF"}
            </span>
            <span className="flag-adoption-count">{row.usageCount != null ? `${row.usageCount} events` : "—"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ServiceHealth({ admin }) {
  const { cronHealth } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-service-health" style={{ gridColumn: "1 / -1" }}>
      <div className="insights-section-head"><div><span className="insights-eyebrow"><Terminal size={13} /> Scheduled infrastructure</span><h2>Edge function and cron health</h2><p className="admin-subtext">Last reported run for dispatch, class reminders, and scheduled pushes.</p></div><span className={`insights-health-summary ${cronHealth && pushCronIssues(cronHealth, LOAD_NOW).length ? "has-issues" : ""}`}><i />{cronHealth === null ? "Unavailable" : cronHealth.length ? `${cronHealth.length} jobs monitored` : "No jobs"}</span></div>
      {cronHealth && pushCronIssues(cronHealth, LOAD_NOW).length > 0 && <p className="admin-subtext" role="alert">{pushCronIssues(cronHealth, LOAD_NOW).join("; ")}. Check the two scheduled functions and their cron jobs.</p>}
      {cronHealth === null ? (
        <div className="insights-service-empty"><AlertTriangle size={19} /><div><strong>Health RPC unavailable</strong><span>Deploy migration <code>20260731120000</code> to enable cron monitoring.</span></div></div>
      ) : cronHealth.length === 0 ? (
        <div className="insights-service-empty"><Terminal size={19} /><div><strong>No cron jobs reported</strong><span>The health endpoint returned an empty result.</span></div></div>
      ) : (
        <div className="insights-service-list">
          {cronHealth.map((j, i) => {
            const ok = (j.status || "").toLowerCase() === "succeeded";
            const stale = isPushCronStale(j, LOAD_NOW);
            return (
              <div key={i} className={`insights-service-row ${!j.last_run ? "is-unknown" : ok && j.active && !stale ? "is-healthy" : "is-unhealthy"}`}>
                <span className="insights-service-dot" /><div><strong>{j.jobname}</strong><span><code>{j.schedule}</code>{j.message ? ` · ${String(j.message).slice(0, 80)}` : ""}</span></div>{!j.active && <span className="insights-paused">Paused</span>}<div className="insights-service-time"><strong>{stale ? "Stale" : j.status || "Never run"}</strong><span>{j.last_run ? new Date(j.last_run).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "No run recorded"}</span></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SelfTest({ admin }) {
  const { runSelfTest, selfTest, selfTesting } = admin;
  return (
    <section className="admin-card admin-g-insights insights-diagnostic-card insights-self-test">
      <div className="insights-card-head"><span><Check size={17} /></span><div><h2>System self-test</h2><p>Seven service checks</p></div>{selfTest && <span className={`insights-test-result ${selfTest.checks.some(check => !check.ok) ? "has-issues" : ""}`}>{selfTest.checks.filter(check => check.ok).length}/{selfTest.checks.length} passed</span>}</div>
      <p className="admin-subtext">Check the database, required push cron jobs and functions, Insights RPCs, and schedule feed. A successful cron run only submits an HTTP request; inspect pg_net responses for 401 errors. This test does not send a notification.</p>
      <button className="admin-btn primary insights-run-test" onClick={runSelfTest} disabled={selfTesting}>
        {selfTesting ? <><RefreshCw size={14} className="spin-icon" /> Running…</> : <><Check size={14} /> Run self-test</>}
      </button>
      {selfTest && (
        <div className="insights-test-list">
          {selfTest.checks.map((c, i) => (
            <div key={i} className={c.ok ? "is-ok" : "is-error"}><span><i />{c.name}</span><small>{c.detail}</small></div>
          ))}
          <small className="insights-test-time">Completed {new Date(selfTest.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</small>
        </div>
      )}
    </section>
  );
}

export function AdminActivityCard({ admin }) {
  const { adminLeaderboard, admin_id, allUsers } = admin;
  return (
    <section className="admin-card admin-g-insights insights-diagnostic-card insights-admin-activity">
      <div className="insights-card-head"><span><ShieldAlert size={17} /></span><div><h2>Admin activity</h2><p>Last seven days</p></div><strong className="insights-enabled-count">{adminLeaderboard.reduce((sum, admin) => sum + admin.count, 0)} actions</strong></div>
      <p className="admin-subtext">Accountability across the admin team, ranked by recorded operations.</p>
      {adminLeaderboard.length === 0 ? (
        <div className="insights-mini-empty">No admin actions logged in the last seven days.</div>
      ) : (
        <div className="insights-leaderboard">
          {adminLeaderboard.map((a, i) => {
            const name = allUsers.find(u => u.user_id === a.id)?.name || (a.id === admin_id ? "You" : a.id.slice(0, 10));
            const top = Object.entries(a.actions).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k.replace(/_/g, " ")} ×${v}`).join(", ");
            return (
              <div key={a.id}><span className="insights-rank">{i + 1}</span><div><strong>{name}</strong><small>{top}</small></div><div><strong>{a.count}</strong><small>{new Date(a.last).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></div></div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function ErrorMonitoring() {
  return (
    <section className="admin-card admin-g-insights insights-diagnostic-card insights-sentry-card">
      <div className="insights-card-head"><span><AlertTriangle size={17} /></span><div><h2>Error monitoring</h2><p>Sentry issue feed</p></div></div>
      <div className="insights-monitor-visual"><span><Activity size={18} /></span><div><strong>Client and edge errors</strong><small>Open the external dashboard for live traces, frequency, and affected releases.</small></div></div>
      <a className="admin-btn outline" href="https://sentry.io/organizations/flames-corp/issues/?project=termflow" target="_blank" rel="noopener noreferrer"><Terminal size={14} /> Open Sentry issues <ChevronRight size={14} /></a>
    </section>
  );
}

export function ApiHealth({ admin }) {
  const { checkApiHealth, healthChecking, healthStatus } = admin;
  return (
    <section className="admin-card admin-g-insights insights-diagnostic-card insights-api-card">
      <div className="insights-card-head">
        <span><Terminal size={17} /></span><div><h2>API health</h2><p>Live endpoint probes</p></div>
        <button onClick={checkApiHealth} disabled={healthChecking} className="admin-btn outline insights-api-run">
          <RefreshCw size={13} className={healthChecking ? "spin-icon" : ""} /> {healthChecking ? "Checking…" : "Run Check"}
        </button>
      </div>
      <div className="insights-api-list">
         {[
           { key: "supabase", label: "Supabase Database", icon: <Database size={14} /> },
           { key: "push",     label: "Push Notification Gateway", icon: <BellRing size={14} /> },
           { key: "sheets",   label: "Schedule Google Apps Script", icon: <FileText size={14} /> },
           { key: "mess",     label: "Mess Menu Google Apps Script", icon: <CalendarDays size={14} /> },
         ].map(({ key, label, icon }) => {
           const s = healthStatus[key];
           const isErr = s === "error" || s === "timeout";
           const tag = !s ? (healthChecking ? "Checking…" : "Not checked") :
                       isErr ? (s === "timeout" ? "Timeout" : "Error") :
                       key === "supabase" ? s : "Operational";
           return (
             <div key={key} className={!s ? "" : isErr ? "is-error" : "is-ok"}><span>{icon}<strong>{label}</strong></span><small>{tag}</small></div>
           );
         })}
      </div>
    </section>
  );
}

export function SyncLog({ admin }) {
  const { displayedLogs, setShowAllLogs, showAllLogs, syncLogs } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-insights insights-sync-log" style={{ gridColumn: "1 / -1" }}>
      <div className="insights-sync-head">
        <div><span className="insights-eyebrow"><Terminal size={13} /> Session activity</span><h2>Schedule sync logs</h2><p>Refresh attempts in this browser session only. These are not logs from other users or the server.</p></div>
        <div className="insights-sync-meta"><span><i className={syncLogs[0]?.status === "error" ? "is-error" : ""} />{syncLogs.length ? `${syncLogs.length} events captured` : "Awaiting first event"}</span>
        {syncLogs.length > 5 && (
          <button className="admin-btn outline" onClick={() => setShowAllLogs(!showAllLogs)}>
            {showAllLogs ? "Show less" : "View all logs"}
          </button>
        )}
        </div>
      </div>
      <div className={`insights-sync-console ${showAllLogs ? "is-expanded" : ""}`}>
        {displayedLogs.length === 0 ? (
          <div className="insights-sync-empty"><Activity size={18} /><span>No schedule refreshes recorded in this session yet. Use the app's Refresh button to test the feed.</span></div>
        ) : (
          displayedLogs.map((log, i) => (
            <div key={i} className={log.status === "error" ? "is-error" : ""}>
              <time dateTime={new Date(log.ts).toISOString()} title={new Date(log.ts).toLocaleString("en-IN")}>{new Date(log.ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
              <strong><i />{log.status.toUpperCase()}</strong>
              <div className="insights-sync-detail">
                <span className="insights-sync-context">{log.source || "Source unavailable (earlier event)"} · {log.trigger || "Refresh"}{log.step ? ` · ${log.step}` : ""}</span>
                <span className="insights-sync-message">{log.message}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export function AuditTrail({ admin }) {
  const {
    auditActionFilter, auditExpandedId, auditLogs, auditSearch, exportCsv, filteredAuditLogs,
    setAuditActionFilter, setAuditExpandedId, setAuditSearch,
  } = admin;
  return (
    <section className="admin-card admin-span-all admin-g-moderation admin-audit-trail" style={{ gridColumn: "1 / -1" }}>
      <div className="audit-head">
        <div><span className="moderation-eyebrow"><Terminal size={13} /> Accountability</span><h2>Admin audit trail</h2><p className="admin-subtext">A searchable record of the last 200 administrative actions.</p></div>
        <button className="admin-btn outline audit-export" onClick={() => {
          const rows = filteredAuditLogs.map(l => [l.created_at, l.action, l.admin_id, JSON.stringify(l.details || {})]);
          exportCsv("admin_audit_logs.csv", ["created_at", "action", "admin_id", "details"], rows);
        }}><Download size={14} /> Export CSV</button>
      </div>
      <div className="audit-metrics">
        <div><span>Recorded</span><strong>{auditLogs.length}</strong><small>recent actions</small></div>
        <div><span>Action types</span><strong>{new Set(auditLogs.map(log => log.action)).size}</strong><small>distinct operations</small></div>
        <div><span>Administrators</span><strong>{new Set(auditLogs.map(log => log.admin_id)).size}</strong><small>active identities</small></div>
      </div>
      <div className="audit-toolbar">
        <label className="admin-search-control"><Search size={15} /><input value={auditSearch} onChange={e => setAuditSearch(e.target.value)} placeholder="Search action, admin or details" aria-label="Search audit logs" />{auditSearch && <button type="button" onClick={() => setAuditSearch("")} aria-label="Clear audit search"><X size={14} /></button>}</label>
        <label className="admin-select-control"><Filter size={15} /><select value={auditActionFilter} onChange={e => setAuditActionFilter(e.target.value)} aria-label="Filter audit action"><option value="all">All actions</option>{[...new Set(auditLogs.map(l => l.action))].sort().map(a => <option key={a} value={a}>{a.replace(/_/g, " ")}</option>)}</select></label>
        <span className="audit-result-count"><strong>{filteredAuditLogs.length}</strong> matched</span>
      </div>
      <div className="audit-list">
        {filteredAuditLogs.length === 0 ? <div className="moderation-empty"><span><Search size={20} /></span><strong>No matching activity</strong><p>Try a broader search or reset the action filter.</p><button type="button" className="admin-btn outline" onClick={() => { setAuditSearch(""); setAuditActionFilter("all"); }}>Clear filters</button></div> : filteredAuditLogs.slice(0, 60).map((log) => {
          let Icon = FileText;
          let tone = "neutral";
          if (log.action.includes("save") || log.action.includes("refresh")) { Icon = Save; tone = "info"; }
          else if (log.action.includes("cancel") || log.action.includes("override") || log.action.includes("edit")) { Icon = AlertTriangle; tone = "watch"; }
          else if (log.action.includes("ban") || log.action.includes("delete") || log.action.includes("clear")) { Icon = Trash2; tone = "risk"; }
          const hasDetails = Object.keys(log.details || {}).length > 0;
          const isExpanded = auditExpandedId === log.id;
          return <article key={log.id} className={`audit-row is-${tone} ${isExpanded ? "is-expanded" : ""}`}>
            <span className="audit-icon"><Icon size={15} /></span>
            <div className="audit-row-main"><strong>{log.action.replace(/_/g, " ")}</strong><span>Admin · {log.admin_id}</span></div>
            <time dateTime={log.created_at}>{new Date(log.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
            {hasDetails ? <button type="button" className="audit-detail-toggle" onClick={() => setAuditExpandedId(isExpanded ? null : log.id)} aria-expanded={isExpanded}><span>{isExpanded ? "Hide" : "Details"}</span><ChevronRight size={15} /></button> : <span className="audit-no-details">No details</span>}
            {isExpanded && <pre>{JSON.stringify(log.details, null, 2)}</pre>}
          </article>;
        })}
      </div>
      {filteredAuditLogs.length > 60 && <p className="audit-limit-note">Showing the first 60 matching records. Export CSV for the complete filtered result.</p>}
    </section>
  );
}

export function LegacyDatabaseExplorer({ admin }) {
  const {
    copyDatabaseRow, dbColumn, dbColumns, dbCopyStatus, dbError, dbLoadedAt, dbLoading, dbRows, dbSearch,
    dbSelectedRow, dbTable, filteredDbRows, selectedDbTable, setDbColumn, setDbCopyStatus, setDbRefreshKey,
    setDbSearch, setDbSelectedRow, setDbTable,
  } = admin;
  return (
    LEGACY_DATABASE_EXPLORER && <>
    <section className="admin-card admin-span-all admin-g-database database-workspace" style={{ gridColumn: "1 / -1" }}>
      <div className="database-hero">
        <div className="database-hero-copy">
          <span className="database-eyebrow"><Activity size={13} /> Data operations</span>
          <h2><Database size={22} /> Database explorer</h2>
          <p>Inspect the latest records across TermFlow's operational datasets.</p>
          <span className="database-readonly"><Shield size={13} /> Read-only · capped at 50 rows</span>
        </div>
        <button type="button" className="admin-btn database-refresh" onClick={() => setDbRefreshKey(key => key + 1)} disabled={dbLoading}>
          <RefreshCw size={15} className={dbLoading ? "spin-icon" : ""} /> {dbLoading ? "Refreshing…" : "Refresh data"}
        </button>
      </div>
    
      <div className="database-metrics" aria-label="Current dataset summary">
        <div><span>Dataset</span><strong>{selectedDbTable.label}</strong></div>
        <div><span>Loaded rows</span><strong>{dbLoading ? "—" : dbRows.length}</strong></div>
        <div><span>Columns</span><strong>{dbLoading ? "—" : dbColumns.length}</strong></div>
        <div><span>Last synced</span><strong>{dbLoadedAt ? dbLoadedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Waiting"}</strong></div>
      </div>
    
      <div className="database-layout">
        <nav className="database-datasets" aria-label="Database tables">
          <div className="database-section-label"><Database size={13} /> Datasets <span>{DATABASE_TABLES.length}</span></div>
          <div className="database-table-picker">
            {DATABASE_TABLES.map(table => (
              <button
                type="button"
                key={table.id}
                className={dbTable === table.id ? "active" : ""}
                aria-current={dbTable === table.id ? "page" : undefined}
                onClick={() => { setDbTable(table.id); setDbSearch(""); setDbColumn("all"); setDbCopyStatus(""); }}
              >
                <span className="database-picker-icon"><FileText size={15} /></span>
                <span className="database-picker-copy"><strong>{table.label}</strong><small>{table.description}</small></span>
                <ChevronRight size={15} className="database-picker-arrow" />
              </button>
            ))}
          </div>
        </nav>
    
        <div className="database-main">
          <div className="database-context">
            <div><span className="database-context-label">Active dataset</span><strong>{selectedDbTable.label}</strong><small>{selectedDbTable.description}</small></div>
            <span className={`database-live-state ${dbError ? "is-error" : dbLoading ? "is-loading" : ""}`}><i />{dbError ? "Unavailable" : dbLoading ? "Loading" : "Live snapshot"}</span>
          </div>
    
          {!dbLoading && !dbError && dbRows.length > 0 && (
            <div className="admin-workspace-toolbar database-filters">
              <label className="admin-search-control"><Search size={16} /><input value={dbSearch} onChange={e => setDbSearch(e.target.value)} placeholder={`Search ${selectedDbTable.label.toLowerCase()}…`} aria-label="Search loaded database rows" />{dbSearch && <button type="button" onClick={() => setDbSearch("")} aria-label="Clear database search"><X size={14} /></button>}</label>
              <label className="admin-select-control"><ListFilter size={15} /><select value={dbColumn} onChange={e => setDbColumn(e.target.value)} aria-label="Choose database column"><option value="all">All columns</option>{dbColumns.map(column => <option key={column} value={column}>{column}</option>)}</select></label>
              <span className="database-result-count"><strong>{filteredDbRows.length}</strong> of {dbRows.length} rows</span>
            </div>
          )}
    
          <div className="database-grid">
            <div className="admin-table-wrapper database-table-shell">
              {dbLoading ? <div className="database-state"><RefreshCw size={22} className="spin-icon" /><strong>Loading {selectedDbTable.label.toLowerCase()}</strong><span>Fetching the latest available records…</span></div> : dbError ? <div className="database-state database-error"><AlertTriangle size={22} /><strong>Could not load this dataset</strong><span>{dbError}</span><button type="button" className="admin-btn outline" onClick={() => setDbRefreshKey(key => key + 1)}>Try again</button></div> : dbRows.length === 0 ? <div className="database-state"><Database size={22} /><strong>No records found</strong><span>{selectedDbTable.label} is currently empty.</span></div> : filteredDbRows.length === 0 ? <div className="database-state"><Search size={22} /><strong>No matching rows</strong><span>Try another search term or switch the selected column.</span><button type="button" className="admin-btn outline" onClick={() => { setDbSearch(""); setDbColumn("all"); }}>Clear filters</button></div> : (
                <table className="database-table">
                  <thead><tr><th className="database-row-number">#</th>{dbColumns.map(column => <th key={column}>{column}</th>)}<th className="database-inspect-col">Action</th></tr></thead>
                  <tbody>{filteredDbRows.map((row, i) => (
                    <tr
                      key={row.id || row.user_id || row.group_id || i}
                      className={dbSelectedRow === row ? "is-selected" : ""}
                      onClick={() => { setDbSelectedRow(row); setDbCopyStatus(""); }}
                      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDbSelectedRow(row); setDbCopyStatus(""); } }}
                      tabIndex={0}
                      aria-label={`Inspect row ${i + 1}`}
                    >
                      <td className="database-row-number">{i + 1}</td>
                      {dbColumns.map(column => { const value = row[column]; const text = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—"); return <td key={column} title={text}><span className={`database-cell ${value === null || value === undefined ? "is-null" : typeof value === "boolean" ? `is-boolean is-${value}` : typeof value === "object" ? "is-object" : ""}`}>{typeof value === "boolean" ? (value ? "True" : "False") : text}</span></td>; })}
                      <td><button type="button" className="database-inspect" onClick={e => { e.stopPropagation(); setDbSelectedRow(row); setDbCopyStatus(""); }}><Eye size={14} /> Inspect</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
    
            <aside className={`database-inspector ${dbSelectedRow ? "has-selection" : ""}`} aria-live="polite">
              <div className="database-inspector-head">
                <div><span>Row inspector</span>{dbSelectedRow && <small>{Object.keys(dbSelectedRow).length} fields</small>}</div>
                {dbSelectedRow && <div className="database-inspector-actions"><button type="button" onClick={copyDatabaseRow} aria-label="Copy row JSON">{dbCopyStatus === "Copied" ? <Check size={15} /> : <Copy size={15} />}<span>{dbCopyStatus || "Copy JSON"}</span></button><button type="button" onClick={() => { setDbSelectedRow(null); setDbCopyStatus(""); }} aria-label="Close row inspector"><X size={15} /></button></div>}
              </div>
              {dbSelectedRow ? <div className="database-field-list">{Object.entries(dbSelectedRow).map(([key, value]) => { const text = typeof value === "object" && value !== null ? JSON.stringify(value, null, 2) : String(value ?? "null"); return <div className="database-field" key={key}><span>{key}</span><code className={value === null || value === undefined ? "is-null" : ""}>{text}</code></div>; })}</div> : <div className="database-inspector-empty"><span><Eye size={20} /></span><strong>Select a row</strong><p>Click anywhere on a row or use its Inspect action to see every field here.</p></div>}
            </aside>
          </div>
        </div>
      </div>
    </section>
    </>
  );
}

export function NotificationDiagnosticsCard({ admin }) {
  const { activeTab, allUsers, diagnosticUserId, myRole, setDiagnosticUserId, setSelectedUser } = admin;
  return (
    activeTab === 'insights' && hasAdminCapability(myRole,'diagnostics.read') && <AdminNotificationDiagnostics workspace="insights" key={diagnosticUserId || 'all'} userId={diagnosticUserId} onClear={()=>setDiagnosticUserId(null)} onInspect={id => { const student=allUsers.find(row=>row.user_id===id); if(student) setSelectedUser(student); }} />
  );
}

export function ActiveUsersWindow({ admin }) {
  const {
    activeUsersListModalOpen, adminRoster, admin_id, allUsers, exportCsv, fetchDashboardData, flags,
    isReadOnlyAdmin, loadingUsers, presenceAsOf, presenceHistoryAvailable, pushSubscribersList, removeWithUndo,
    setActiveUsersListModalOpen, setFlags, setSelectedUser, startImpersonation, statsLoading, weeklyPresence,
  } = admin;
  return (
    activeUsersListModalOpen && (
      <AdminModal
        showHeader={false}
        onClose={() => setActiveUsersListModalOpen(false)}
        className="admin-active-users-modal"
        width="var(--admin-active-users-modal-width, 700px)"
      >
        <ActiveUsersTodayPanel
          onClose={() => setActiveUsersListModalOpen(false)}
          users={allUsers} day={weeklyPresence[6]} historyAvailable={presenceHistoryAvailable}
          asOf={presenceAsOf} pushIds={pushSubscribersList} roster={adminRoster}
          bannedIds={flags.bannedUsers || []} loading={statsLoading || loadingUsers}
          onRefresh={fetchDashboardData} readOnly={isReadOnlyAdmin} exportCsv={exportCsv} legend={LEGEND}
          onInspect={u => { setSelectedUser(u); setActiveUsersListModalOpen(false); }}
          onViewAs={u => { if (isReadOnlyAdmin) return; setActiveUsersListModalOpen(false); startImpersonation(u); }}
          onToggleBan={u => {
            if (isReadOnlyAdmin) return;
            const previous = flags.bannedUsers || [];
            const wasBanned = previous.includes(u.user_id);
            if (!wasBanned && !confirm(`Stage a ban for ${u.name || u.user_id}? Deploy configuration to apply it.`)) return;
            setFlags(f => ({ ...f, bannedUsers: wasBanned ? (f.bannedUsers || []).filter(id => id !== u.user_id) : [...new Set([...(f.bannedUsers || []), u.user_id])] }));
            logAdminAction(admin_id, wasBanned ? "unban_user" : "ban_user", { target_user: u.user_id });
            removeWithUndo(`${wasBanned ? "Unbanned" : "Banned"} ${u.name || "user"} (Deploy to apply)`, () => setFlags(f => ({ ...f, bannedUsers: previous })));
          }}
        />
      </AdminModal>
    )
  );
}

export function PushSubscribersWindow({ admin }) {
  const {
    allUsers, pushSubCount, pushSubscribersList, pushSubscribersModalOpen, setPushSubscribersModalOpen,
    setSelectedUser,
  } = admin;
  return (
    pushSubscribersModalOpen && (
      <AdminModal
        title={
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <BellRing size={18} color="var(--blue-text)" />
            <span>Push Notification Subscribers ({pushSubCount})</span>
          </span>
        }
        subtitle="Devices currently subscribed to web push broadcasts. Click any user to view details."
        onClose={() => setPushSubscribersModalOpen(false)}
        width={540}
      >
        {pushSubscribersList.length > 0 ? (
          <div className="admin-active-user-list admin-scroll-hide">
            {allUsers.filter(u => pushSubscribersList.includes(u.user_id)).map(u => {
              const initials = (u.name || "?").split(" ").map(w => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "U";
              return (
                <div
                  key={u.user_id}
                  className="admin-active-user-row"
                  onClick={() => { setSelectedUser(u); setPushSubscribersModalOpen(false); }}
                >
                  <div className="admin-active-user-left">
                    <div className="admin-active-user-avatar" style={{ background: "linear-gradient(135deg, var(--blue) 0%, #06B6D4 100%)" }}>
                      {initials}
                    </div>
                    <div className="admin-active-user-meta">
                      <div className="admin-active-user-name">{u.name}</div>
                      <div className="admin-active-user-tags">
                        <span className="admin-tag-push"><BellRing size={9} /> Enrolled Device</span>
                        {u.email && <span className="admin-tag-courses">{u.email}</span>}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={15} className="admin-active-user-chevron" />
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ color: "var(--muted)", textAlign: "center", padding: 28, background: "var(--bg)", borderRadius: 14, border: "1px solid var(--border)" }}>
            <BellRing size={32} style={{ opacity: 0.3, marginBottom: 8, margin: "0 auto", display: "block" }} />
            <p style={{ margin: 0, fontWeight: 600 }}>The push subscriber list requires a database update.</p>
            <p style={{ fontSize: 13, marginTop: 8 }}>Run the updated <code>get_admin_stats</code> SQL migration in Supabase to fetch user IDs securely.</p>
            <button
              type="button"
              className="admin-btn outline"
              style={{ marginTop: 14, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}
              onClick={() => {
                const sql = `-- Update get_admin_stats to return push_user_ids\ncreate or replace function public.get_admin_stats()\nreturns jsonb language sql stable security definer set search_path = public as $$\n  with dev_ids as (select dev_user_id as id from _migration_map where dev_user_id is not null)\n  select jsonb_build_object(\n    'push_subscriptions', (select count(*) from push_subscriptions ps where ps.user_id not in (select id from dev_ids)),\n    'push_users', (select count(distinct ps.user_id) from push_subscriptions ps where ps.user_id not in (select id from dev_ids)),\n    'push_user_ids', (select coalesce(jsonb_agg(distinct ps.user_id), '[]'::jsonb) from push_subscriptions ps where ps.user_id not in (select id from dev_ids)),\n    'friend_pings', (select count(*) from friend_pings),\n    'skips_by_course', (select coalesce(jsonb_agg(jsonb_build_array(s.code, s.cnt) order by s.cnt desc), '[]'::jsonb) from (select split_part(a.session_key, '_', 3) as code, count(*) as cnt from attendance a where a.status = 'absent' and a.user_id not in (select id from dev_ids) and split_part(a.session_key, '_', 3) <> '' group by 1 order by cnt desc limit 5) s)\n  );\n$$;\ngrant execute on function public.get_admin_stats() to authenticated;`;
                navigator.clipboard?.writeText(sql);
                alert("SQL migration copied to clipboard! Paste and run it in the Supabase SQL Editor.");
              }}
            >
              <Copy size={13} />
              <span>Copy SQL Migration</span>
            </button>
          </div>
        )}
      </AdminModal>
    )
  );
}
