import React, { useEffect, useState } from "react";
import apiClient from "../api/client";

export default function CoachCornerPortal() {
  const [clients, setClients] = useState([]);
  const [requests, setRequests] = useState([]);
  const [myComments, setMyComments] = useState([]);
  const [isCoachMode, setIsCoachMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [selectedClient, setSelectedClient] = useState(null);
  const [drilldownPoints, setDrilldownPoints] = useState([]);
  const [newCalories, setNewCalories] = useState(750);
  const [commentDate, setCommentDate] = useState("2026-12-15");
  const [commentText, setCommentText] = useState("");
  const [banner, setBanner] = useState("");

  const loadPortalData = async (search = "") => {
    try {
      const rosterRes = await apiClient.get(`/api/v1/coach/clients${search ? `?search=${encodeURIComponent(search)}` : ""}`);
      setClients(rosterRes.data.clients || []);
      setIsCoachMode(true);
    } catch {
      setIsCoachMode(false);
      const [reqRes, commRes] = await Promise.all([
        apiClient.get("/api/v1/coach/my-requests"),
        apiClient.get("/api/v1/coach/comments"),
      ]);
      setRequests(reqRes.data.requests || []);
      setMyComments(commRes.data.comments || []);
    }
  };

  useEffect(() => {
    loadPortalData();
  }, []);

  const handleSeedDemoCoach = async () => {
    const res = await apiClient.post("/api/v1/coach/seed-demo-coach");
    setBanner(
      `Demo Coach seeded (${res.data.demo_coach_email} / ${res.data.demo_coach_password}) and linkage request sent! Approve below, then sign in as Coach to test the roster.`
    );
    loadPortalData();
  };

  const handleRespondRequest = async (linkId, approve) => {
    await apiClient.post(`/api/v1/coach/requests/${linkId}/respond`, { approve });
    setBanner(approve ? "Coach access approved (FR16)." : "Coach access revoked immediately (FR16).");
    loadPortalData();
  };

  const handleInviteAthlete = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      await apiClient.post("/api/v1/coach/link-request", { athlete_email: inviteEmail.trim() });
      setBanner(`Linkage request sent to ${inviteEmail}. Waiting for Athlete approval (FR15).`);
      setInviteEmail("");
      loadPortalData(searchQuery);
    } catch (err) {
      setBanner(err?.response?.data?.detail || "Unable to send linkage request.");
    }
  };

  const handleSelectClient = async (athleteId) => {
    try {
      const res = await apiClient.get(`/api/v1/coach/clients/${athleteId}/dashboard?window=30d`);
      setSelectedClient(res.data);
      setNewCalories(res.data.target_daily_active_calories || 600);
      setDrilldownPoints([]);
    } catch (err) {
      setBanner(err?.response?.data?.detail || "Access blocked until Athlete approves linkage.");
    }
  };

  const handleLoadBiometrics = async (athleteId, activityId) => {
    const res = await apiClient.get(`/api/v1/coach/clients/${athleteId}/activities/${activityId}/biometrics`);
    setDrilldownPoints(res.data.points || []);
  };

  const handleUpdateCalories = async (e) => {
    e.preventDefault();
    if (!selectedClient) return;
    await apiClient.patch(`/api/v1/coach/clients/${selectedClient.athlete_id}/target-calories`, {
      target_daily_active_calories: Number(newCalories),
    });
    setBanner(`Updated ${selectedClient.athlete_email} target to ${newCalories} kcal/day (FR19).`);
    handleSelectClient(selectedClient.athlete_id);
    loadPortalData(searchQuery);
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    if (!selectedClient || !commentText.trim()) return;
    await apiClient.post(`/api/v1/coach/clients/${selectedClient.athlete_id}/comments`, {
      target_date: commentDate,
      comment_text: commentText.trim(),
    });
    setCommentText("");
    setBanner("Coaching feedback saved to Athlete calendar (FR18).");
    handleSelectClient(selectedClient.athlete_id);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Coach's Corner Portal</h1>
          <p className="text-sm text-slate-400">
            Multi-tenant Coach-Athlete RBAC linkage, read-only telemetry drill-down, goal tuning & feedback (FR14–FR19)
          </p>
        </div>
        {!isCoachMode && (
          <button
            onClick={handleSeedDemoCoach}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Simulate Demo Coach Request
          </button>
        )}
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-4 py-3 text-xs text-emerald-200">
          {banner}
        </div>
      )}

      {!isCoachMode ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Coach Access Permissions (FR16)</h2>
            {requests.length === 0 ? (
              <p className="text-xs text-slate-400">
                No Coach linkage requests yet. Click "Simulate Demo Coach Request" above to test the approval & revocation handshake.
              </p>
            ) : (
              requests.map((rq) => (
                <div key={rq.link_id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-200">{rq.coach_email}</p>
                    <p className="text-xs text-slate-400">
                      Status: {rq.is_approved ? "Approved (Read-Only Telemetry Active)" : "Pending / Revoked"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRespondRequest(rq.link_id, true)}
                      className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleRespondRequest(rq.link_id, false)}
                      className="rounded bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-600"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-100">Coach Calendar Feedback Notes (FR18)</h2>
            {myComments.length === 0 ? (
              <p className="text-xs text-slate-400">No Coach comments posted on your training calendar yet.</p>
            ) : (
              myComments.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                  <span className="text-xs font-semibold text-indigo-400">{c.target_date}</span>
                  <p className="mt-1 text-sm text-slate-200">{c.comment_text}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <form onSubmit={handleInviteAthlete} className="flex gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Link Athlete by exact email (FR15)..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
                Request Access
              </button>
            </form>

            <div className="flex gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  loadPortalData(e.target.value);
                }}
                placeholder="Search linked Athlete roster (FR14)..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 bg-slate-950 text-slate-400">
                <tr>
                  <th className="px-4 py-3">Athlete</th>
                  <th className="px-4 py-3">Consent Status</th>
                  <th className="px-4 py-3">Daily Target</th>
                  <th className="px-4 py-3">Last Synced</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((cl) => (
                  <tr key={cl.link_id} className="border-b border-slate-800/60">
                    <td className="px-4 py-3 font-medium text-white">
                      <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600/30 text-xs font-bold text-indigo-300">
                        {cl.avatar_initials}
                      </span>
                      {cl.athlete_email}
                    </td>
                    <td className="px-4 py-3">
                      {cl.is_approved ? (
                        <span className="rounded bg-emerald-900/60 px-2 py-0.5 text-emerald-300">Approved</span>
                      ) : (
                        <span className="rounded bg-amber-900/60 px-2 py-0.5 text-amber-300">Pending Approval</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{cl.target_daily_active_calories ? `${cl.target_daily_active_calories} kcal` : "—"}</td>
                    <td className="px-4 py-3">{cl.last_synced_at ? new Date(cl.last_synced_at).toLocaleString() : "—"}</td>
                    <td className="px-4 py-3">
                      <button
                        disabled={!cl.is_approved}
                        onClick={() => handleSelectClient(cl.athlete_id)}
                        className="rounded bg-slate-800 px-3 py-1 text-xs font-semibold text-indigo-300 hover:bg-slate-700 disabled:opacity-40"
                      >
                        Inspect Dashboard (FR17)
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedClient && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
                <h3 className="text-sm font-semibold text-white">
                  Read-Only Telemetry & Second-by-Second Drill-Down: {selectedClient.athlete_email}
                </h3>
                <div className="max-h-56 overflow-y-auto space-y-2">
                  {selectedClient.activities.map((act) => (
                    <div key={act.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 p-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-100">{act.activity_type}</span>{" "}
                        <span className="text-slate-400">({act.source_format}) — {act.active_calories_kcal} kcal</span>
                      </div>
                      <button
                        onClick={() => handleLoadBiometrics(selectedClient.athlete_id, act.id)}
                        className="rounded bg-indigo-600/30 px-2.5 py-1 text-indigo-300 hover:bg-indigo-600/50"
                      >
                        1s Stream
                      </button>
                    </div>
                  ))}
                </div>
                {drilldownPoints.length > 0 && (
                  <div className="rounded border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
                    <p className="font-semibold text-indigo-300 mb-1">
                      Granular Biometric Stream ({drilldownPoints.length} samples):
                    </p>
                    <p className="text-slate-400">
                      {drilldownPoints
                        .slice(0, 8)
                        .map((p) => `${p.heart_rate_bpm || "--"} bpm`)
                        .join(" -> ")}
                    </p>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-5">
                <form onSubmit={handleUpdateCalories} className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Adjust Athlete Daily Active Calorie Target (FR19)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="100"
                      max="10000"
                      value={newCalories}
                      onChange={(e) => setNewCalories(e.target.value)}
                      className="w-36 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                    />
                    <button type="submit" className="rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
                      Update Target
                    </button>
                  </div>
                </form>

                <form onSubmit={handlePostComment} className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Leave Calendar Date Coaching Feedback — Max 500 Chars (FR18)
                  </label>
                  <input
                    type="date"
                    value={commentDate}
                    onChange={(e) => setCommentDate(e.target.value)}
                    className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                  <textarea
                    maxLength={500}
                    rows={3}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Enter training recovery or exertion feedback..."
                    className="w-full rounded border border-slate-700 bg-slate-950 p-2.5 text-xs text-white"
                  />
                  <button type="submit" className="rounded bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
                    Post Feedback ({commentText.length}/500)
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
