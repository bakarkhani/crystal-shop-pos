import { useEffect, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { inviteStaffMember, listStaff, setStaffMember } from "../lib/supabase";
import { useAuth } from "../lib/useAuth";

const staffAdminEnabled = process.env.NEXT_PUBLIC_STAFF_ADMIN_ENABLED === "true";

// Owner-only. Auth invitations are created by a narrowly scoped server route;
// membership changes use the audited trusted RPC and retain last-owner guards.
function StaffPage() {
  const me = useAuth();
  const [staff, setStaff] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState({ email: "", displayName: "", operationId: "", resend: false });

  async function load() {
    const res = await listStaff();
    setLoaded(true);
    if (!res.ok) {
      setStatus(`Could not load staff: ${res.reason}`);
      return;
    }
    setStaff(res.staff);
  }

  useEffect(() => {
    load();
  }, []);

  async function change(member, next) {
    if (!staffAdminEnabled) {
      setStatus("Staff changes remain disabled until migration 016 and signed owner acceptance pass.");
      return;
    }
    const verb = next.active === false ? "Deactivate" : next.active === true && !member.active ? "Reactivate" : `Make ${next.role}`;
    if (!window.confirm(`${verb} "${member.display_name}"?`)) return;
    const reason = window.prompt("Reason for this audited staff change:", "Owner staff administration");
    if (!reason || !reason.trim()) {
      setStatus("A reason is required. No change was made.");
      return;
    }
    setBusy(true);
    const res = await setStaffMember({
      operationId: crypto.randomUUID(),
      userId: member.user_id,
      displayName: member.display_name,
      role: next.role ?? member.role,
      active: next.active ?? member.active,
      reason: reason.trim(),
    });
    setBusy(false);
    setStatus(res.ok ? "Saved." : `Not changed: ${res.reason}`);
    load();
  }

  async function submitInvite(event) {
    event.preventDefault();
    if (!staffAdminEnabled || busy) return;
    const operationId = invite.operationId || crypto.randomUUID();
    setInvite((current) => ({ ...current, operationId }));
    setBusy(true);
    const res = await inviteStaffMember({
      operationId,
      email: invite.email,
      displayName: invite.displayName,
      reason: "Owner employee invitation",
      resend: invite.resend,
    });
    setBusy(false);
    if (res.ok) {
      setStatus(res.invitation.status === "already_active" ? "This employee account is already active." : "Invitation prepared. The employee should use the email link to set a password.");
      setInvite({ email: "", displayName: "", operationId: "", resend: false });
      load();
    } else {
      setStatus(`Invitation not completed: ${res.reason}`);
    }
  }

  return (
    <>
      <Head>
        <title>Staff — Crystal Shop</title>
      </Head>
      <Nav title="Staff" />
      <div className="container">
        <p className="hint" style={{ marginTop: 0 }}>
          Invitations and staff changes use the owner-only server boundary. Deactivated accounts lose access on their next request.
        </p>
        <form className="card" onSubmit={submitInvite} style={{ marginBottom: 16 }}>
          <h2 style={{ marginTop: 0 }}>Invite employee</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="staff-name">Display name</label>
              <input id="staff-name" value={invite.displayName} maxLength={80} required disabled={!staffAdminEnabled || busy} onChange={(event) => setInvite((current) => ({ ...current, displayName: event.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="staff-email">Email</label>
              <input id="staff-email" type="email" autoCapitalize="none" autoCorrect="off" value={invite.email} required disabled={!staffAdminEnabled || busy} onChange={(event) => setInvite((current) => ({ ...current, email: event.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="staff-role">Role</label>
              <select id="staff-role" value="staff" disabled><option value="staff">Staff</option></select>
            </div>
          </div>
          <label className="hint" style={{ display: "block", marginBottom: 12 }}>
            <input type="checkbox" checked={invite.resend} disabled={!staffAdminEnabled || busy} onChange={(event) => setInvite((current) => ({ ...current, resend: event.target.checked }))} />{" "}
            Resend password setup instructions for an existing employee
          </label>
          <button className="btn" type="submit" disabled={!staffAdminEnabled || busy}>{busy ? "Please wait…" : "Invite employee"}</button>
          {!staffAdminEnabled && <p className="hint">Invitations remain disabled until local invitation acceptance is enabled.</p>}
        </form>
        {status && <p className="hint" role="status">{status}</p>}
        {!loaded ? (
          <p className="hint">Loading…</p>
        ) : staff.length === 0 ? (
          <div className="empty-state">No staff accounts found.</div>
        ) : (
          staff.map((m) => {
            const isMe = me.profile && me.profile.userId === m.user_id;
            return (
              <div className="card item-row" key={m.user_id}>
                <div>
                  <div className="item-name">
                    {m.display_name}
                    {isMe ? " (you)" : ""}
                  </div>
                  <div className="item-meta">
                    {m.role === "owner" ? "Owner" : "Staff"} · {m.active ? "Active" : "Deactivated"}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn secondary" disabled={!staffAdminEnabled || busy} onClick={() => change(m, { role: m.role === "owner" ? "staff" : "owner" })}>
                    {m.role === "owner" ? "Make staff" : "Make owner"}
                  </button>
                  <button type="button" className={`btn ${m.active ? "danger" : "secondary"}`} disabled={!staffAdminEnabled || busy} onClick={() => change(m, { active: !m.active })}>
                    {m.active ? "Deactivate" : "Reactivate"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

export default function Staff() {
  return (
    <RequireAuth role="owner">
      <StaffPage />
    </RequireAuth>
  );
}
