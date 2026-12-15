import React from "react";
import { Activity, BarChart3, LogOut, ShieldCheck, UploadCloud, UserCheck, Users, Watch } from "lucide-react";

export default function Navbar({ activeTab, onSelectTab, user, onLogout }) {
  const navItems = [
    { id: "dashboard", label: "Athlete Dashboard", icon: BarChart3 },
    { id: "devices", label: "Connect Device", icon: Watch },
    { id: "sync", label: "File & Manual Sync", icon: UploadCloud },
    { id: "coach", label: "Coach's Corner", icon: Users },
    { id: "profile", label: "Athlete Profile (FR3)", icon: UserCheck },
  ];

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-400">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-white">OmniFit Sync</span>
            <span className="ml-2 rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-medium text-emerald-300">
              v0.8 Week 7
            </span>
          </div>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex flex-wrap gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectTab(item.id)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      isActive
                        ? "bg-emerald-500 text-slate-950"
                        : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="ml-2 flex items-center gap-2 border-l border-slate-800 pl-3 text-xs text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="font-medium">{user.email}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                {user.role}
              </span>
              <button
                onClick={onLogout}
                className="ml-1 flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-rose-500/20 hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
