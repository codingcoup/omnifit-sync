import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Flame, HeartPulse, Moon, Sparkles, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import apiClient from "../api/client";
import ExertionBarChart from "../components/ExertionBarChart";
import SleepRecoveryChart from "../components/SleepRecoveryChart";

const WINDOWS = [
  { id: "7d", label: "Rolling 7-Day" },
  { id: "30d", label: "Rolling 30-Day" },
  { id: "12m", label: "12-Month View" },
];

export default function AthleteDashboard({ activities = [], onDataSeeded }) {
  const [windowRange, setWindowRange] = useState("7d");
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [selectedStream, setSelectedStream] = useState(null);
  const [loadingStream, setLoadingStream] = useState(false);

  const loadMetrics = useCallback(async (win) => {
    setLoading(true);
    try {
      const res = await apiClient.get(`/api/v1/dashboard/metrics?window=${win}`);
      setMetrics(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics(windowRange);
  }, [windowRange, loadMetrics, activities.length]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await apiClient.post("/api/v1/dashboard/seed-demo");
      await loadMetrics(windowRange);
      onDataSeeded?.();
    } finally {
      setSeeding(false);
    }
  };

  const handleInspectActivity = async (activityId) => {
    setLoadingStream(true);
    try {
      const res = await apiClient.get(`/api/v1/dashboard/activities/${activityId}/biometrics`);
      setSelectedStream(res.data);
    } finally {
      setLoadingStream(false);
    }
  };

  const getAlert = (name) => metrics?.alerts?.find((a) => a.metric === name);

  const renderDeviationBadge = (alertObj) => {
    if (!alertObj) return null;
    if (alertObj.is_alert) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
          <AlertTriangle className="h-3 w-3" />
          {alertObj.deviation_pct > 0 ? `+${alertObj.deviation_pct}%` : `${alertObj.deviation_pct}%`} vs 30d avg (! {'>'}25%)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        {alertObj.deviation_pct > 0 ? `+${alertObj.deviation_pct}%` : `${alertObj.deviation_pct}%`} vs 30d avg
      </span>
    );
  };

  const summary = metrics?.summary;
  const series = metrics?.series || [];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div>
          <h1 className="text-xl font-bold text-white">Unified Athlete Analytics Dashboard</h1>
          <p className="text-xs text-slate-400">
            Cross-ecosystem exertion, sleep-to-recovery HRV trends, and ±25% rolling baseline alerts (FR10–FR13).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={seeding}
            className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {seeding ? "Seeding 14d Data..." : "Seed 14-Day Multi-Device Trend"}
          </button>

          <div className="flex rounded-lg bg-slate-950 p-1">
            {WINDOWS.map((w) => (
              <button
                key={w.id}
                onClick={() => setWindowRange(w.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  windowRange === w.id
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Summary Cards with FR13 +/-25% Deviation Alert Badges */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Avg Daily Active Calories</span>
            <Flame className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary ? `${summary.avg_daily_active_calories_kcal} kcal` : "--"}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            {renderDeviationBadge(getAlert("Active Calories"))}
            <span className="text-[11px] text-slate-500">
              30d base: {summary?.baseline_30d?.active_calories_kcal || 0}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Avg Nightly Sleep</span>
            <Moon className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary ? `${(summary.avg_sleep_minutes / 60).toFixed(1)} hrs` : "--"}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            {renderDeviationBadge(getAlert("Sleep Duration"))}
            <span className="text-[11px] text-slate-500">
              ({summary?.avg_sleep_minutes || 0} min)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Avg HRV Recovery (RMSSD)</span>
            <HeartPulse className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {summary ? `${summary.avg_hrv_rmssd_ms} ms` : "--"}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            {renderDeviationBadge(getAlert("HRV Recovery"))}
            <span className="text-[11px] text-slate-500">
              30d base: {summary?.baseline_30d?.hrv_rmssd_ms || 0} ms
            </span>
          </div>
        </div>
      </div>

      {/* Main Recharts Visualizations (FR11 & FR12) */}
      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-xs text-slate-400">
          Computing normalized time-series aggregations...
        </div>
      ) : series.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-xs text-slate-400">
          No workouts in this calendar window yet. Click <strong>Seed 14-Day Multi-Device Trend</strong> above or upload a file in <em>Data Sync & Upload</em>!
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <ExertionBarChart
            series={series}
            targetCalories={metrics?.target_daily_active_calories || 600}
          />
          <SleepRecoveryChart series={series} />
        </div>
      )}

      {/* Second-by-Second Telemetry Drill-Down Section */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Granular Workout Telemetry Drill-Down
              </h3>
              <p className="text-xs text-slate-400">
                Select any synced session with biometric stream points to inspect high-resolution Heart Rate & GPS telemetry.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {activities.slice(0, 8).map((act) => (
            <button
              key={act.id}
              onClick={() => handleInspectActivity(act.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                selectedStream?.activity_id === act.id
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
              }`}
            >
              #{act.id} {act.activity_type} ({act.source_format}) • {act.biometric_points_count} pts
            </button>
          ))}
        </div>

        {loadingStream && (
          <p className="mt-4 text-xs text-slate-400">Loading biometric stream...</p>
        )}

        {selectedStream && !loadingStream && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between text-xs">
              <span className="font-semibold text-white">
                Session #{selectedStream.activity_id}: {selectedStream.activity_type} ({selectedStream.source_format})
              </span>
              <span className="text-slate-400">
                {selectedStream.points.length} telemetry samples | Avg HR: {selectedStream.avg_heart_rate_bpm || "--"} bpm
              </span>
            </div>

            {selectedStream.points.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Summary-only session (no granular second-by-second stream attached). Select a Garmin/GPX or seeded workout!
              </p>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selectedStream.points} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="timestamp_utc"
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      tickFormatter={(v) => v.slice(11, 19)}
                    />
                    <YAxis domain={["auto", "auto"]} tick={{ fill: "#f43f5e", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "12px" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="heart_rate_bpm"
                      name="Heart Rate (bpm)"
                      stroke="#f43f5e"
                      fill="#f43f5e"
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

