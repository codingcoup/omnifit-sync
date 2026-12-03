import React, { useState } from "react";
import { Save } from "lucide-react";
import apiClient from "../api/client";

export default function AthleteProfileCard({ user, onProfileUpdated }) {
  const [birthYear, setBirthYear] = useState(user?.birth_year || 1995);
  const [sex, setSex] = useState(user?.biological_sex || "Male");
  const [heightCm, setHeightCm] = useState(user?.height_cm || 180);
  const [weightKg, setWeightKg] = useState(user?.weight_kg || 81.5);
  const [targetKcal, setTargetKcal] = useState(user?.target_daily_active_calories || 650);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    try {
      const res = await apiClient.put("/api/v1/auth/profile", {
        birth_year: parseInt(birthYear, 10),
        biological_sex: sex,
        height_cm: parseFloat(heightCm),
        weight_kg: parseFloat(weightKg),
        target_daily_active_calories: parseInt(targetKcal, 10),
      });
      onProfileUpdated(res.data);
      setMsg("Athlete biometric baseline saved to PostgreSQL/SQLite (FR3).");
    } catch (err) {
      setMsg(err.response?.data?.detail || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-lg font-bold text-white">Introductory Athlete Biometric Profile (FR3)</h2>
      <p className="mt-1 text-xs text-slate-400">
        Configures baseline physiological parameters and daily Active Calorie targets used across dashboard strain alerts.
      </p>

      <form onSubmit={handleSave} className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-slate-300">Birth Year</label>
          <input
            type="number"
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300">Biological Sex</label>
          <select
            value={sex}
            onChange={(e) => setSex(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300">Height (cm)</label>
          <input
            type="number"
            step="0.1"
            value={heightCm}
            onChange={(e) => setHeightCm(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300">Weight (kg)</label>
          <input
            type="number"
            step="0.1"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-300">
            Target Daily Active Calories (kcal)
          </label>
          <input
            type="number"
            value={targetKcal}
            onChange={(e) => setTargetKcal(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div className="sm:col-span-2 flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-400">{msg}</span>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Athlete Profile"}
          </button>
        </div>
      </form>
    </div>
  );
}
