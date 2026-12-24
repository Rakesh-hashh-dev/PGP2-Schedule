import TermFlowIcon from "./TermFlowIcon.jsx";
import { Suspense, lazy } from 'react';
import { winterAttributes } from '../lib/winter.js';
import { ArrowRight, Layers, LogOut, Compass } from 'lucide-react';
import { NAV_ITEMS } from '../lib/navItems.js';
import { useAppControls } from '../lib/appControls.js';
import { bidflowCatalogNotice } from '../lib/bidflowPlan.js';
import { isPgp1Catalog } from '../lib/studentCohort.js';
import { SnowCard, WinterIntro, WinterLights, WinterMenu, WinterPreferences } from './WinterTouches.jsx';
import '../styles/pgp1-welcome.css';
import '../styles/winter.css';

const none = () => ({ default: () => null });
const WinterAmbience = lazy(() => import('./WinterAmbience.jsx').catch(none));
const DiwaliFireworks = lazy(() => import('./DiwaliFireworks.jsx').catch(none));
const NewYearCelebration = lazy(() => import('./NewYearCelebration.jsx').catch(none));
const ChristmasWordmark = lazy(() => import('./ChristmasWordmark.jsx').catch(() => ({ default: () => 'TermFlow' })));

const featureIds = ['fullSchedule', 'courseHub', 'attendance', 'planner', 'exams', 'assignments', 'friends', 'split'];

export default function Pgp1Welcome({ user, winter, motion = true, now, accountPreview, onOpenBidFlow, onExplore, onSwitchWorkspace, signOut }) {
  const controls = useAppControls();
  const config = controls.payload.bidflow;
  const notice = isPgp1Catalog(config.cohort) ? bidflowCatalogNotice(controls) : 'The PGP1 elective catalog is awaiting publication.';
  const name = user.firstName || user.fullName || 'Student';
  const features = featureIds.map(id => NAV_ITEMS.find(item => item.id === id));

  const season = winter?.full ? winter.campaign : null;
  const christmas = season?.occasion === 'christmas';
  // New Year has its own panel below, so the heading stays the usual welcome.
  const heading = christmas ? `Merry Christmas, ${name}.` : season?.occasion === 'sankranti' ? `Happy Makar Sankranti, ${name}.` : `Welcome to TermFlow, ${name}.`;

  return <main {...winterAttributes(winter)} className="pgp1-welcome-page" id="main-content" tabIndex={-1}>
    <WinterPreferences winter={winter} />
    {season && <Suspense fallback={null}>
      <WinterAmbience phase={season.phase} occasion={season.occasion} effects={winter.effects} />
      {season.fireworks && winter.effects?.motion && <DiwaliFireworks enabled bold motion={motion} saver={winter.effects.saver} />}
    </Suspense>}
    <header className="pgp1-welcome-bar">
      <div className="pgp1-wordmark"><TermFlowIcon alt="" /><div><strong>{christmas ? <Suspense fallback="TermFlow"><ChristmasWordmark /></Suspense> : 'TermFlow'}</strong><span>PGP1 · 2026–28 {accountPreview && '· Account preview'}</span></div></div>
      <div className="pgp1-welcome-actions">{accountPreview && <button className="pgp1-welcome-secondary" type="button" onClick={onSwitchWorkspace}>Switch workspace</button>}<button className="pgp1-welcome-secondary" type="button" onClick={signOut}><LogOut size={16} /> Sign out</button></div>
    </header>
    {christmas && <WinterLights />}
    {winter && <WinterIntro winter={winter} />}
    <div className="pgp1-welcome-intro"><h1>{heading}</h1><p>Your academic workspace for IIM Sambalpur. Plan your electives and discover the tools you can use once your courses are allocated.</p></div>
    {season?.occasion === 'newyear' && <Suspense fallback={null}><NewYearCelebration name={user.firstName || user.fullName} now={winter.now || now} /></Suspense>}
    <SnowCard snow={!!season && winter.prefs.cards !== false} on="pgp1"><section className="pgp1-bidflow-hero" aria-label="BidFlow elective planner">
      <div className="pgp1-bidflow-symbol"><Layers size={34} strokeWidth={1.6} aria-hidden="true" /></div>
      <div><h2>Plan your electives with BidFlow</h2><p>Browse electives, manage credit targets, rank primary and backup choices, and save your bidding plans.</p>{notice && <p className="pgp1-catalog-notice">{notice}</p>}</div>
      <button type="button" className="pgp1-welcome-primary" onClick={onOpenBidFlow}>Go to BidFlow <ArrowRight size={18} /></button>
    </section></SnowCard>
    <section className="pgp1-feature-section" aria-labelledby="pgp1-features-title">
      <h2 id="pgp1-features-title">Explore what TermFlow offers</h2>
      <div className="pgp1-welcome-grid">{features.map(({ id, label, detail, icon: Icon }) => <article className="pgp1-feature-card" key={id}><Icon size={23} strokeWidth={1.75} aria-hidden="true" /><div><h3>{label}</h3><p>{detail}</p></div></article>)}</div>
    </section>
    <section className="pgp1-explore-callout"><div><h2>Take a look around</h2><p>Explore the app while your cohort timetable is being prepared. Course-dependent views will populate once your subjects are assigned.</p></div><button type="button" className="pgp1-welcome-primary" onClick={onExplore}><Compass size={18} /> Explore app <ArrowRight size={16} /></button></section>
    {winter?.campaign && <div className="pgp1-winter-setting"><WinterMenu winter={winter} /></div>}
  </main>;
}
