import React from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export default function SleepRecoveryChart({ series = [] }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-white">
          Daily Sleep-to-Recovery HRV Trend (FR11)
        </h3>
        <p className="text-xs text-slate-400">
          Contrasts total nightly Sleep (minutes) against Heart Rate Variability (RMSSD ms).
        </p>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => v.slice(5)} />
            <YAxis yAxisId="sleep" tick={{ fill: "#38bdf8", fontSize: 11 }} />
            <YAxis yAxisId="hrv" orientation="right" tick={{ fill: "#a78bfa", fontSize: 11 }} />
            <Tooltip
              contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", borderRadius: "0.5rem", fontSize: "12px" }}
            />
            <Legend wrapperStyle={{ fontSize: "12px" }} />
            <Line
              yAxisId="sleep"
              type="monotone"
              dataKey="sleep_minutes"
              name="Sleep Duration (min)"
              stroke="#38bdf8"
              strokeWidth={2.5}
              dot={{ r: 3 }}
            />
            <Line
              yAxisId="hrv"
              type="monotone"
              dataKey="hrv_rmssd_ms"
              name="HRV Recovery (ms)"
              stroke="#a78bfa"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
