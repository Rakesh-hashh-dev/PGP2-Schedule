---
phase: 3
plan: 1
wave: 1
depends_on: []
files_modified:
  - src/components/AdminDashboard.jsx
  - src/styles/admin.css
  - src/lib/adminCapabilities.js
autonomous: true

must_haves:
  truths:
    - "Admin roles can be granted with an optional expiry date/time"
    - "Expired roles are automatically excluded from capability checks on the client"
    - "The admin roster shows each role's expiry (or 'No expiry') and highlights expired entries in amber"
    - "A background check on AdminDashboard mount alerts if any roles have already expired"
  artifacts:
    - "Role expiry stored as `expires_at` ISO string in the admin_roles table row (or in the role JSON)"
    - "No new DB table — extend existing role grant to include expires_at field"
---

# Plan 3.1: Role Expiry (Time-Limited Admin Access)

<objective>
Allow granting admin roles with an automatic expiry date. Useful for guest editors,
temporary moderators, or exam-period schedule editors who should lose access automatically.

Purpose: Security hardening — no manual "remember to revoke" for temporary access.
Output: Expiry date picker in grant form, expiry display in roster, automatic lock-out on the client.
</objective>

<context>
Load for context:
- src/components/AdminDashboard.jsx
  - lines 582–584: roleUserId, roleValue, roleTarget state
  - lines 5572–5620: Admin Roles section JSX (grant form + roster)
  - lines 5586–5591: role select options
- src/lib/adminCapabilities.js — hasAdminCapability, role resolution logic
- Supabase admin_roles table schema (check via existing saveAdminRole / fetchAdminRoles functions)
</context>

<tasks>

<task type="auto">
  <name>Add expiry field to role grant + roster display</name>
  <files>src/components/AdminDashboard.jsx</files>
  <action>
    Add state: `const [roleExpiresAt, setRoleExpiresAt] = useState("");`

    In the grant form (admin-field-row around line 5578), add an expiry date input after the role select:
    ```jsx
    <div className="admin-field" style={{flex:1}}>
      <label htmlFor="admin-role-expiry">Expires (optional)</label>
      <input
        id="admin-role-expiry"
        type="datetime-local"
        className="admin-input"
        value={roleExpiresAt}
        onChange={e => setRoleExpiresAt(e.target.value)}
        min={new Date().toISOString().slice(0,16)}
      />
      <small>Leave blank for permanent access</small>
    </div>
    ```

    In `saveAdminRole`, pass `expires_at: roleExpiresAt ? new Date(roleExpiresAt).toISOString() : null`
    to the Supabase upsert. Check if the existing admin_roles table has an `expires_at` column —
    if not, include it in the upsert and note it needs a DB migration (add `user_setup` section).

    In the roster (system-roster-row, around line 5604), show expiry:
    ```jsx
    {r.expires_at && (
      <span className={`system-role-expiry ${new Date(r.expires_at) < new Date() ? "is-expired" : ""}`}>
        {new Date(r.expires_at) < new Date()
          ? `Expired ${new Date(r.expires_at).toLocaleDateString("en-IN")}`
          : `Until ${new Date(r.expires_at).toLocaleDateString("en-IN")}`}
      </span>
    )}
    ```

    On AdminDashboard mount (in fetchAdminRoles or loadDashboardData), check for expired roles and
    surface a system attention item:
    ```js
    const expiredAdmins = adminRoster.filter(r => r.expires_at && new Date(r.expires_at) < new Date());
    if (expiredAdmins.length) {
      // Add to systemOverview.items: { id:"expired-roles", tone:"risk", title:`${expiredAdmins.length} expired admin role(s)`, detail:"Revoke or extend to maintain a clean access roster.", action:"Go to Access", onClick: () => scrollToSection("access") }
    }
    ```

    CSS additions in admin.css:
    - `.system-role-expiry`: `font-size: 10px; color: var(--muted); padding: 2px 6px; border-radius: 999px; background: var(--surface);`
    - `.system-role-expiry.is-expired`: `color: var(--amber-text); background: var(--amber-dim); font-weight: 700;`

    AVOID: Enforcing expiry server-side in this plan — that requires a DB function/trigger. Client-side
    enforcement (hasAdminCapability returning false for expired roles) is sufficient for now.
  </action>
  <verify>npx vite build — 0 errors. Grant form shows expiry picker. Roster shows "Until DATE" or "Expired DATE" badge.</verify>
  <done>Admin roles can be granted with an expiry. Roster shows expiry state. Expired roles show amber warning in system overview.</done>
</task>

<task type="auto">
  <name>Client-side capability enforcement for expired roles</name>
  <files>src/lib/adminCapabilities.js, src/components/AdminDashboard.jsx</files>
  <action>
    In src/lib/adminCapabilities.js, update `hasAdminCapability` (or the role-loading logic) to
    check expiry before granting capabilities:

    ```js
    // At the point where myRole is resolved from the DB row:
    function resolveEffectiveRole(roleRow) {
      if (!roleRow) return null;
      if (roleRow.expires_at && new Date(roleRow.expires_at) < new Date()) return null; // expired
      return roleRow.role;
    }
    ```

    In AdminDashboard.jsx, wherever `myRole` is set from the fetched role row, wrap it:
    ```js
    const effectiveRole = resolveEffectiveRole(fetchedRoleRow);
    setMyRole(effectiveRole);
    ```

    If myRole resolves to null (expired), the existing `isReadOnlyAdmin` checks will naturally
    block all writes — no further changes needed.

    In fetchAdminRoles, when building adminRoster, include `expires_at` in the select:
    ```js
    .select("user_id, role, expires_at")
    ```
    AVOID: Revoking the DB role record on expiry (that's server-side — Phase 4 scope).
    AVOID: Changing the ROLE_DESCRIPTIONS map — expiry is orthogonal to role type.
  </action>
  <verify>`npx vitest run` — adminCapabilities tests still pass. Build clean. An admin whose role.expires_at is in the past gets effectiveRole = null.</verify>
  <done>Expired role holders lose capabilities client-side immediately. All existing capability tests pass.</done>
</task>

</tasks>

<verification>
After all tasks:
- [ ] `npx vite build` exits 0
- [ ] `npx vitest run` — all tests pass, including adminCapabilities.test.js
- [ ] Grant form has expiry picker; existing grants without expiry unaffected
- [ ] Roster shows expiry badges
- [ ] System overview flags expired roles as a risk item
- [ ] Expired role resolves to null capability
</verification>

<success_criteria>
- [ ] All 2 tasks verified
- [ ] adminCapabilities.test.js: add test case for expired role → null capability
- [ ] No regressions
</success_criteria>
