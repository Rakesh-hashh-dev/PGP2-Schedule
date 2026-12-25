// A student's companion: how it stands, and every correction an admin can make.
import { useState } from 'react';
import { PETS, getPetByKey } from '../components/greetingPets.jsx';
import { logAdminAction } from '../lib/adminAudit.js';
import { SERVER_LEVEL_CAP } from '../lib/pet.js';
import { supabase } from '../lib/supabase';
import { Panel, Tag } from './ui.jsx';

const LEVELS = Array.from({ length: SERVER_LEVEL_CAP }, (_, index) => index + 1);
const first = data => (Array.isArray(data) ? data[0] : data);

export default function StudentCompanion({ admin, user, canEdit }) {
  const { admin_id, petState: pet, petStatus, requestAdminConfirmation, setPetStateNonce } = admin;
  const [xp, setXp] = useState(100), [level, setLevel] = useState(1), [unlock, setUnlock] = useState(PETS[0].key);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(null);
  const name = user.name || 'this student', off = pet?.companion_enabled === false;
  const species = pet?.pet_key ? getPetByKey(pet.pet_key) : null;

  // Each correction: one database call, a line in the admin log, then a fresh read.
  const run = async ({ call, args, log, details, done }) => {
    setBusy(true); setMessage(null);
    const { data, error } = await supabase.rpc(call, { p_user_id: user.user_id, ...args });
    setBusy(false);
    if (error) return setMessage({ bad: true, text: `Not saved. ${error.message}` });
    setPetStateNonce(value => value + 1);
    setMessage({ text: done(data) });
    await logAdminAction(admin_id, log, { target_user: user.user_id, ...details?.(data) });
    return undefined;
  };
  const ask = (title, impact, action, confirmLabel, tone = 'warning') => requestAdminConfirmation({ title, description: 'This saves at once.', impact, tone, confirmLabel, onConfirm: () => run(action) });
  const now = data => `Now level ${first(data)?.level}, ${first(data)?.total_xp} XP.`;
  const changeXp = sign => ask(`${sign > 0 ? 'Add' : 'Remove'} ${xp} XP ${sign > 0 ? 'to' : 'from'} ${name}?`, 'What they earned themselves is kept, so you can undo this with the opposite amount.', {
    call: 'admin_adjust_pet_xp', args: { p_delta: sign * xp }, log: 'adjust_pet_xp', done: now,
    details: data => ({ delta: sign * xp, resulting_level: first(data)?.level, resulting_xp: first(data)?.total_xp }),
  }, sign > 0 ? 'Add XP' : 'Remove XP');
  const grant = () => ask(`Give ${name} at least level ${level}?`, 'If they are already higher, nothing changes.', {
    call: 'admin_set_pet_level', args: { p_level: level }, log: 'grant_pet_level', done: data => `They are at least level ${first(data)?.level ?? level} now.`,
    details: data => ({ requested_level: level, resulting_level: first(data)?.level ?? level }),
  }, 'Give level');
  const setExactly = () => ask(`Set ${name} to exactly level ${level}?`, 'If they earned more than this, their level goes down. What they earned is kept, so this can be undone.', {
    call: 'admin_set_pet_level_exact', args: { p_level: level }, log: 'set_pet_level_exact', done: now,
    details: data => ({ requested_level: level, resulting_level: first(data)?.level, resulting_xp: first(data)?.total_xp }),
  }, 'Set level', 'danger');
  const fixes = [
    ['Remove the adjustment', 'Back to only the XP they earned', !pet?.granted_xp, () => ask('Remove the admin adjustment?', 'Their companion goes back to only the XP they earned.', { call: 'admin_reset_pet_adjustment', log: 'reset_pet_adjustment', done: now, details: data => ({ resulting_level: first(data)?.level }) }, 'Remove')],
    ['Clear the name', 'For names other students shouldn\'t see', !pet?.name, () => ask(`Clear the name "${pet.name}"?`, 'It shows its species name instead. They can choose a new one.', { call: 'admin_clear_pet_name', log: 'clear_pet_name', done: data => `Cleared the name "${data}".`, details: data => ({ cleared_name: data }) }, 'Clear name')],
    ['Reset today\'s care', 'They can feed and play again today', !pet, () => run({ call: 'admin_reset_pet_care', log: 'reset_pet_care', done: () => "Today's care is reset." })],
    [off ? 'Switch the companion on' : 'Switch the companion off', off ? 'They see it again' : 'Hides it, and keeps their XP', !pet, () => ask(`Switch the companion ${off ? 'on' : 'off'} for ${name}?`, off ? 'It shows in their app again.' : 'The pet, its page and their XP stop showing. Their XP is kept and you can switch it back on.', { call: 'admin_set_pet_companion', args: { p_enabled: off }, log: 'set_pet_companion', done: () => `The companion is ${off ? 'on' : 'off'} for them now.`, details: () => ({ enabled: off }) }, off ? 'Switch on' : 'Switch off')],
    ['Un-adopt', 'They choose a new companion', !pet?.pet_key, () => ask(`Un-adopt ${name}'s companion?`, 'They choose a companion again. Their XP is kept, so their level comes back.', { call: 'admin_reset_pet', log: 'reset_pet', done: data => `Un-adopted. It was a ${getPetByKey(data).label}. Their XP is kept.`, details: data => ({ previous_pet: data }) }, 'Un-adopt', 'danger'), true],
  ];

  return <div className="as-home">
    <div>
      <Panel title="Companion" action={off ? <Tag tone="bad">Switched off</Tag> : null}>
        {!pet ? <p className="as-quiet" role="status">{{ loading: 'Loading', role: 'Your role can\'t see companions.', error: 'Couldn\'t load their companion. Refresh to try again.' }[petStatus] || 'No companion yet for this student.'}</p> : <>
          <div className="st-pet">
            {species && <span className="dg-pet" data-pet={pet.pet_key} data-motion="off" aria-hidden="true"><species.Svg /></span>}
            <span><strong>{pet.name || species?.label || 'Not adopted yet'}</strong><small>{species ? `${pet.name ? `${species.label}, level` : 'Level'} ${pet.level}` : pet.earned_xp > 0 ? `${pet.earned_xp} XP is saved for when they adopt` : 'They haven\'t chosen one'}</small></span>
          </div>
          <dl className="as-facts">
            <div><dt>Total XP</dt><dd>{pet.total_xp}</dd></div><div><dt>Earned</dt><dd>{pet.earned_xp}</dd></div>
            <div><dt>Admin adjustment</dt><dd>{pet.granted_xp > 0 ? `+${pet.granted_xp}` : pet.granted_xp || 'None'}</dd></div><div><dt>Adopted</dt><dd>{pet.adopted_at ? new Date(pet.adopted_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Not yet'}</dd></div>
          </dl></>}
        {message && <p className={message.bad ? 'as-error st-pad' : 'as-quiet'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
      </Panel>
    </div>
    <div>
      {canEdit ? <Panel title="Corrections"><fieldset className="st-pad st-fixes" disabled={busy}>
        <div className="st-fix"><label className="as-field">XP<input type="number" min="1" step="10" value={xp} onChange={event => setXp(Math.max(0, Number(event.target.value) || 0))} /></label><button type="button" className="as-btn" disabled={xp < 1} onClick={() => changeXp(1)}>Add</button><button type="button" className="as-btn" disabled={xp < 1} onClick={() => changeXp(-1)}>Remove</button></div>
        <div className="st-fix"><label className="as-field">Level<select value={level} onChange={event => setLevel(Number(event.target.value))}>{LEVELS.map(value => <option key={value} value={value}>Level {value}</option>)}</select></label><button type="button" className="as-btn" onClick={grant}>Give at least</button><button type="button" className="as-btn" onClick={setExactly}>Set exactly</button></div>
        <div className="st-fix"><label className="as-field">Companion<select value={unlock} onChange={event => setUnlock(event.target.value)}>{PETS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><button type="button" className="as-btn" disabled={!pet} onClick={() => run({ call: 'admin_grant_pet_unlock', args: { p_pet_key: unlock }, log: 'grant_pet_unlock', done: () => `Unlocked ${getPetByKey(unlock).label}.`, details: () => ({ pet_key: unlock }) })}>Unlock</button></div>
        <ul className="as-lines">{fixes.map(([label, note, disabled, onClick, danger]) => <li key={label}><span className="as-grow">{note}</span><button type="button" className={`as-btn ${danger ? 'danger' : ''}`} disabled={disabled} onClick={onClick}>{label}</button></li>)}</ul>
      </fieldset></Panel> : <Panel title="Corrections"><p className="as-quiet">Your role can&apos;t change companions.</p></Panel>}
    </div>
  </div>;
}
