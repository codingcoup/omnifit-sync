import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import apiClient from "./api/client";
import Navbar from "./components/Navbar";
import AuthGate from "./components/AuthGate";
import FileDropzone from "./components/FileDropzone";
import ManualEntryForm from "./components/ManualEntryForm";
import AthleteProfileCard from "./components/AthleteProfileCard";
import NormalizedActivityTable from "./components/NormalizedActivityTable";

const AthleteDashboard = lazy(() => import("./pages/AthleteDashboard"));
const ConnectDevicesPanel = lazy(() => import("./components/ConnectDevicesPanel"));
const CoachCornerPortal = lazy(() => import("./pages/CoachCornerPortal"));

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [activities, setActivities] = useState([]);
  const [loadingFeed, setLoadingFeed] = useState(false);

  const fetchActivities = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const res = await apiClient.get("/api/v1/ingest/activities");
      setActivities(res.data.activities || []);
    } catch {
      // Ignore expired token
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("omnifit_jwt");
    if (!token) return;
    apiClient
      .get("/api/v1/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => localStorage.removeItem("omnifit_jwt"));
  }, []);

  useEffect(() => {
    if (user) {
      apiClient
        .post("/api/v1/devices/auto-sync-all")
        .catch(() => {})
        .finally(() => fetchActivities());
    }
  }, [user, fetchActivities]);

  const handleLogout = () => {
    localStorage.removeItem("omnifit_jwt");
    setUser(null);
    setActivities([]);
  };

  const totalCalories = activities.reduce((sum, a) => sum + (a.active_calories_kcal || 0), 0);
  const ecosystemsCount = new Set(activities.map((a) => a.source_format)).size;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-6xl px-4 py-8">
        {!user ? (
          <AuthGate onAuthenticated={setUser} />
        ) : (
          <Suspense
            fallback={
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-xs text-slate-400">
                Loading module...
              </div>
            }
          >
            {activeTab === "dashboard" ? (
              <AthleteDashboard activities={activities} onDataSeeded={fetchActivities} />
            ) : activeTab === "devices" ? (
              <ConnectDevicesPanel onSyncComplete={fetchActivities} />
            ) : activeTab === "coach" ? (
              <CoachCornerPortal />
            ) : activeTab === "profile" ? (
              <AthleteProfileCard user={user} onProfileUpdated={setUser} />
            ) : (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                    <p className="text-xs text-slate-400">Normalized Sessions</p>
                    <p className="mt-1 text-2xl font-bold text-white">{activities.length}</p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                    <p className="text-xs text-slate-400">Cumulative Active Calories</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-400">
                      {totalCalories.toFixed(0)}{" "}
                      <span className="text-sm font-normal text-slate-400">
                        / {user.target_daily_active_calories} kcal daily goal
                      </span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                    <p className="text-xs text-slate-400">Harmonized Source Formats</p>
                    <p className="mt-1 text-2xl font-bold text-sky-400">{ecosystemsCount} Ecosystems</p>
                  </div>
                </div>

                <FileDropzone onSyncComplete={fetchActivities} />
                <ManualEntryForm userId={user.id} onSyncComplete={fetchActivities} />
                <NormalizedActivityTable
                  activities={activities}
                  onRefresh={fetchActivities}
                  loading={loadingFeed}
                />
              </div>
            )}
          </Suspense>
        )}
      </main>
    </div>
  );
}
