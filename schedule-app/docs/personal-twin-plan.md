# Personal AI Twin — Plan (2026-12-09)

Status: **DRAFT — awaiting approval.** No code yet.

## What it is

A per-student assistant ("your twin") that knows *your* TermFlow state and answers
in natural language — and, in phase 2, answers *friends* on your behalf within limits
you set.

Examples:
- "Am I free Thursday 4–6pm?" / "When can I fit a 2h study block this week?"
- "What's due before Friday?" / "Can I skip Monday's FIN class?" (attendance forecast)
- "Plan my evening" → proposes a busy block / focus session, you tap to confirm.
- Phase 2: a friend asks "is Raku free after 5?" → your twin answers from your
  availability only (never course list, attendance, notes) unless you allow more.

## What already exists (reuse, don't rebuild)

| Twin fact | Source |
|---|---|
| Classes (today/week, overrides, cancellations, rooms) | App.jsx `visible` / `allClasses` + `lib/overrides.js` |
| Free windows | `lib/studentPlanner.js` `findFreeWindows`, `lib/friends.js` `findFreeSlots` |
| Deadlines | `lib/assignments.js` + `studentPlanner.flattenAssignments` |
| Attendance risk / "can I skip" | `studentPlanner.buildAttendanceForecast`, `attendance.courseSkipStats` |
| Busy blocks + accepted meetups | `lib/socialAvailability.js` `loadSocialAvailability` |
| Daily brief | `studentPlanner.buildDailyBrief` |
| Mess menu | `lib/messFeed.js` |

There is **no LLM anywhere in the app today** — this adds the first one.

## Architecture

```
Browser (TwinPanel.jsx)
  ├─ lib/twinContext.js   builds a compact, deterministic JSON snapshot from the
  │                       pure planner functions above (next 7 days only)
  ├─ POST /functions/v1/twin  { snapshot, messages }
  └─ executes "action" tool proposals locally ONLY after the user taps Confirm
       (saveBusyBlock, createMeetup draft, focus timer)

Edge fn  supabase/functions/twin/index.ts  (Deno, npm:@anthropic-ai/sdk)
  ├─ auth: Clerk JWT → sub (same pattern as student-allocation)
  ├─ quota: twin_usage table, N messages / user / day (RPC, service role)
  ├─ Messages API, manual tool loop, streaming back to the client
  └─ ANTHROPIC_API_KEY as a Supabase secret (never in the bundle)
```

### Why these choices
- **Snapshot from the client, not server reads.** Most of this state (enrollment,
  attendance, assignments) is computed/stored client-side; the planner logic is already
  tested JS. Re-implementing it in the edge fn would duplicate logic. It's the user's
  own data, so client-supplied is fine for the personal twin.
- **Read tools are answered from the snapshot inside the edge fn** (`get_free_windows`,
  `get_deadlines`, `get_attendance`, `get_day`), so the prompt stays small and the model
  pulls detail only when needed.
- **Write actions are proposals, never auto-executed.** The model emits
  `propose_busy_block` / `propose_meetup`; the UI renders a confirm card. Human-in-the-loop
  is the reason for a hand-written loop over the Messages API rather than Managed Agents
  (also: no container/sandbox needed, no session-runtime billing).
- **Stable system prompt + tool list cached** (prompt caching); volatile snapshot goes in
  the user turn after the cache breakpoint.

## Phases

**Phase 1 — Personal twin (this build)**
1. `lib/twinContext.js` + Vitest tests (snapshot shape, 7-day window, size cap).
2. Migration: `twin_usage(user_id, day, count)` + `twin_bump_usage()` RPC (service role only).
3. Edge fn `twin` (auth, quota, tool loop, SSE stream, refusal/error handling).
4. `TwinPanel.jsx` — chat sheet (mobile) / side panel (desktop), suggested prompts,
   confirm cards for proposals, "what my twin knows" disclosure.
5. Entry points: Today view chip + command palette + sidebar Tools group.
6. Feature flag via app controls so it can be switched off remotely.

**Phase 2 — Friends ask your twin (later, separate approval)**
- Per-user "twin sharing" setting: Off / Availability only (default) / + deadlines.
- Server-side: friend's question answered from *your* `social_busy_blocks` + shared
  course list only (already shared via share codes). Needs an RLS-safe RPC; no client
  snapshot of someone else.

## Decisions needed from you

1. **Model / cost.** Default per Anthropic guidance is **Claude Opus 5.5**
   ($4 in / $20 out per 1M tokens) at `effort: low` for chat. Rough cost: ~3K input +
   ~300 output per message ≈ **$0.018/message** (less with caching). 300 students × 5
   msgs/day ≈ ~$27/day. Cheaper options are Sonnet 5.5 (~half) or Haiku 5.5 (~1/40th) —
   your call; I won't pick a cheaper model unless you say so.
2. **Daily quota per student** (proposed: 20 messages/day, admins unlimited).
3. **API key** — you need an Anthropic Console key set as a Supabase secret:
   `npx supabase secrets set ANTHROPIC_API_KEY=... --project-ref fzhfbttlbfpnwhempyav`
   (you run this; I won't handle the key).
4. **Name** — "Twin", "Ask TermFlow", or tie it to the pet companion (e.g. Luna answers)?
5. **Lite-on-launch?** Ship Phase 1 behind the flag to admins only first (recommended),
   then open to everyone.

## Privacy
- Snapshot sent only when the user opens the twin and sends a message; nothing stored
  server-side except the daily counter. No conversation logging (state this in the panel).
- Snapshot excludes: friends' data, chats, notes, placement data, pet data.

## Verification
- Vitest for twinContext + tool handlers (pure).
- Local edge fn via `supabase functions serve` + curl transcript.
- Browser check on http://localhost:5701 (desktop + mobile width); you verify before
  any commit (per your workflow rule — nothing committed/pushed unless you ask).
