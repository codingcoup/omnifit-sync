import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, Link2, RefreshCw, Smartphone, Unplug, Watch, Wifi } from "lucide-react";
import apiClient from "../api/client";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

const BRAND_ACCENTS = {
  OURA: "border-teal-500/40 bg-teal-500/10 text-teal-300",
  GARMIN: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  APPLE: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  SAMSUNG: "border-indigo-500/40 bg-indigo-500/10 text-indigo-300",
};

export default function ConnectDevicesPanel({ onSyncComplete }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState(null);
  const [copiedProvider, setCopiedProvider] = useState(null);
  const [bannerMsg, setBannerMsg] = useState("");

  const fetchDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/api/v1/devices");
      setDevices(res.data.devices || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices]);

  const handleConnect = async (provider) => {
    setBusyProvider(provider);
    setBannerMsg("");
    try {
      const res = await apiClient.post(`/api/v1/devices/${provider}/connect`);
      if (res.data.oauth_authorize_url) {
        window.open(res.data.oauth_authorize_url, "_blank", "noopener,noreferrer");
      }
      setBannerMsg(`${provider} linked! Auto-sync pulled initial telemetry into your dashboard.`);
      await fetchDevices();
      onSyncComplete?.();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSyncNow = async (provider) => {
    setBusyProvider(provider);
    setBannerMsg("");
    try {
      const res = await apiClient.post(`/api/v1/devices/${provider}/sync`);
      setBannerMsg(
        `${provider} synced (${res.data.inserted_count} new, ${res.data.overwritten_count} updated).`
      );
      await fetchDevices();
      onSyncComplete?.();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider) => {
    setBusyProvider(provider);
    setBannerMsg("");
    try {
      await apiClient.delete(`/api/v1/devices/${provider}`);
      setBannerMsg(`${provider} disconnected and auto-sync token revoked.`);
      await fetchDevices();
    } finally {
      setBusyProvider(null);
    }
  };

  const copyWebhookUrl = (provider, relPath) => {
    navigator.clipboard.writeText(`${API_BASE}${relPath}`);
    setCopiedProvider(provider);
    setTimeout(() => setCopiedProvider(null), 2000);
  };

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Connect Wearable Devices &amp; Auto-Sync</h1>
            <p className="mt-1 text-xs text-slate-400">
              Link Oura Ring, Garmin Connect, Apple Watch, and Samsung Health to pull workouts, sleep, and HRV automatically into your unified PostgreSQL feed.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Wifi className="h-3.5 w-3.5" />
            Background Auto-Sync Active (15-min interval)
          </span>
        </div>

        {bannerMsg && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            {bannerMsg}
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-xs text-slate-400">
          Loading wearable device integrations...
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {devices.map((dev) => {
            const isBusy = busyProvider === dev.provider;
            const accent = BRAND_ACCENTS[dev.provider] || "border-slate-700 bg-slate-800 text-slate-200";
            return (
              <div
                key={dev.provider}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`rounded-xl border p-2.5 ${accent}`}>
                        {dev.provider === "APPLE" || dev.provider === "SAMSUNG" ? (
                          <Smartphone className="h-5 w-5" />
                        ) : (
                          <Watch className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">{dev.name}</h3>
                        <p className="text-[11px] text-slate-400">{dev.protocol}</p>
                      </div>
                    </div>

                    {dev.is_connected ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Connected
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] text-slate-400">
                        Not Linked
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {dev.streams.map((s) => (
                      <span
                        key={s}
                        className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300"
                      >
                        {s}
                      </span>
                    ))}
                  </div>

                  {dev.is_connected && dev.webhook_url && (dev.provider === "APPLE" || dev.provider === "SAMSUNG") && (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px]">
                      <div className="flex items-center justify-between text-slate-400">
                        <span>Auto-Push Mobile Webhook Endpoint (iOS Shortcut / Health Connect):</span>
                        <button
                          type="button"
                          onClick={() => copyWebhookUrl(dev.provider, dev.webhook_url)}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedProvider === dev.provider ? "Copied!" : "Copy URL"}
                        </button>
                      </div>
                      <code className="mt-1 block truncate font-mono text-slate-200">
                        {API_BASE}{dev.webhook_url}
                      </code>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
                  <span className="text-[11px] text-slate-500">
                    {dev.last_synced_at
                      ? `Last synced: ${new Date(dev.last_synced_at).toLocaleTimeString()}`
                      : "Ready for automatic telemetry sync"}
                  </span>

                  {!dev.is_connected ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConnect(dev.provider)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {isBusy ? "Connecting..." : `Connect ${dev.provider}`}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSyncNow(dev.provider)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`} />
                        Sync Now
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDisconnect(dev.provider)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
                      >
                        <Unplug className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
