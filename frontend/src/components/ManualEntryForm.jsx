import React, { useState } from "react";
import { PlusCircle } from "lucide-react";
import apiClient from "../api/client";
import ConflictModal from "./ConflictModal";

export default function ManualEntryForm({ userId, onSyncComplete }) {
  const [activityType, setActivityType] = useState("Run");
  const [startTimeLocal, setStartTimeLocal] = useState("2026-12-03T07:30");
  const [durationMinutes, setDurationMinutes] = useState("45");
  const [avgHr, setAvgHr] = useState("148");
  const [calories, setCalories] = useState("410");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [conflictState, setConflictState] = useState(null);

  const submitManual = async (conflictMode = "prompt") => {
    setSubmitting(true);
    setErrorMsg("");
    setFeedback("");
    try {
      const payload = {
        user_id: userId,
        activity_type: activityType,
        start_time_utc: new Date(startTimeLocal).toISOString(),
        duration_minutes: parseFloat(durationMinutes),
        estimated_avg_hr_bpm: parseInt(avgHr, 10),
        estimated_active_calories_kcal: parseFloat(calories),
      };
      const res = await apiClient.post(`/api/v1/ingest/manual?conflict_mode=${conflictMode}`, payload);
      setConflictState(null);
      setFeedback(
        `Manual ${activityType} logged! Inserted: ${res.data.inserted_count}, Overwritten: ${res.data.overwritten_count}, Skipped: ${res.data.skipped_count}.`
      );
      onSyncComplete?.();
    } catch (err) {
      if (err.response?.status === 409) {
        setConflictState({
          sourceLabel: `Manual ${activityType} Entry`,
          message: err.response.data.detail?.message || "Manual workout overlaps existing session.",
          conflicts: err.response.data.detail?.conflicts || [],
        });
      } else {
        const detail = err.response?.data?.detail;
        setErrorMsg(typeof detail === "string" ? detail : "Validation error on manual workout fields.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-white">Manual Workout Fallback (FR20)</h3>
          <p className="text-xs text-slate-400">
            Normalizes non-wearable workouts directly into the unified PostgreSQL <code>activities</code> schema.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); submitManual("prompt"); }}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div>
          <label className="block text-xs font-medium text-slate-300">Activity Type</label>
          <select
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value="Run">Run</option>
            <option value="Cycle">Cycle</option>
            <option value="Swim">Swim</option>
            <option value="Strength">Strength</option>
            <option value="Walk">Walk</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">Start Time</label>
          <input
            type="datetime-local"
            required
            value={startTimeLocal}
            onChange={(e) => setStartTimeLocal(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">Duration (min)</label>
          <input
            type="number"
            step="0.5"
            min="1"
            max="1440"
            required
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">Est. Avg HR (bpm)</label>
          <input
            type="number"
            min="30"
            max="240"
            required
            value={avgHr}
            onChange={(e) => setAvgHr(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">Active Calories (kcal)</label>
          <input
            type="number"
            min="0"
            max="15000"
            required
            value={calories}
            onChange={(e) => setCalories(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-5 flex items-center justify-between pt-1">
          <div className="text-xs">
            {feedback && <span className="text-emerald-400">{feedback}</span>}
            {errorMsg && <span className="text-rose-400">{errorMsg}</span>}
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <PlusCircle className="h-4 w-4" />
            {submitting ? "Saving..." : "Log Manual Activity"}
          </button>
        </div>
      </form>

      {conflictState && (
        <div className="mt-4">
          <ConflictModal
            conflictState={conflictState}
            busy={submitting}
            onResolve={(mode) => submitManual(mode)}
            onCancel={() => setConflictState(null)}
          />
        </div>
      )}
    </div>
  );
}
