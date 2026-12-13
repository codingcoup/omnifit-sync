import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export default function ExertionBarChart({ series = [], targetCalories = 600 }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white">
            Cumulative Daily Physical Exertion (FR12)
          </h3>
          <p className="text-xs text-slate-400">
            Aggregates Active Calories (kcal) across Garmin, Apple Health, GPX & Manual logs vs. {targetCalories} kcal goal.
          </p>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={series} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => v.slice(5)} />
            <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
            <Tooltip
              contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", borderRadius: "0.5rem", fontSize: "12px" }}
              labelStyle={{ color: "#f8fafc", fontWeight: 600 }}
            />
            <ReferenceLine
              y={targetCalories}
              stroke="#f59e0b"
              strokeDasharray="4 4"
              label={{ value: "Goal", fill: "#fbbf24", fontSize: 11, position: "insideTopRight" }}
            />
            <Bar dataKey="active_calories_kcal" name="Active Calories (kcal)" fill="#10b981" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
