import React from "react";
import { Database, RefreshCw } from "lucide-react";

const BADGE_COLORS = {
  APPLE_XML: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  GARMIN_FIT: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  SPATIAL_GPX: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  MANUAL_LOG: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  OURA_API: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  GARMIN_CLOUD: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  APPLE_WEBHOOK: "bg-pink-500/15 text-pink-300 border-pink-500/30",
  SAMSUNG_HEALTH: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
};

export default function NormalizedActivityTable({ activities, onRefresh, loading }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-emerald-400" />
          <div>
            <h3 className="text-base font-semibold text-white">
              Unified Normalized Telemetry Records ({activities.length})
            </h3>
            <p className="text-xs text-slate-400">
              Live database readback from <code>GET /api/v1/ingest/activities</code> across all wearable ecosystems (FR7, FR8).
            </p>
          </div>
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:border-emerald-500/50 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Feed
        </button>
      </div>

      {activities.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
          No normalized sessions stored yet. Drop <code>apple_health_sample.xml</code> or <code>garmin_trail_sample.gpx</code> above, or log a manual workout!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="pb-2.5 pr-4">Source Ecosystem</th>
                <th className="pb-2.5 pr-4">Activity</th>
                <th className="pb-2.5 pr-4">Start Time (UTC)</th>
                <th className="pb-2.5 pr-4">Duration</th>
                <th className="pb-2.5 pr-4">Active kcal</th>
                <th className="pb-2.5 pr-4">Avg HR / HRV</th>
                <th className="pb-2.5">Stream Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {activities.map((act) => (
                <tr key={act.id} className="hover:bg-slate-800/40">
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        BADGE_COLORS[act.source_format] || "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {act.source_format}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-semibold text-white">{act.activity_type}</td>
                  <td className="py-3 pr-4 font-mono text-[11px] text-slate-300">
                    {new Date(act.start_time_utc).toISOString().replace("T", " ").slice(0, 19)}Z
                  </td>
                  <td className="py-3 pr-4">{act.duration_minutes.toFixed(1)} min</td>
                  <td className="py-3 pr-4 text-emerald-300">
                    {act.active_calories_kcal > 0 ? `${act.active_calories_kcal.toFixed(1)} kcal` : "--"}
                  </td>
                  <td className="py-3 pr-4">
                    {act.avg_heart_rate_bpm
                      ? `${act.avg_heart_rate_bpm} bpm`
                      : act.hrv_rmssd_ms
                      ? `HRV ${act.hrv_rmssd_ms} ms`
                      : "--"}
                  </td>
                  <td className="py-3 font-mono text-slate-400">{act.biometric_points_count} pts</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

