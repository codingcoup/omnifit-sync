import React from "react";
import { AlertTriangle } from "lucide-react";

export default function ConflictModal({ conflictState, onResolve, onCancel, busy }) {
  if (!conflictState) return null;

  const { message, conflicts = [], sourceLabel } = conflictState;

  return (
    <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-5 shadow-lg">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <div className="flex-1">
          <h3 className="text-sm font-bold text-amber-300">
            Duplicate Timestamp Conflict Detected (+/-60s Window &mdash; FR9)
          </h3>
          <p className="mt-1 text-xs text-slate-300">
            {message} Source: <span className="font-semibold text-white">{sourceLabel}</span>
          </p>

          <div className="mt-3 space-y-2 rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs">
            {conflicts.map((c, idx) => (
              <div key={idx} className="flex flex-wrap justify-between gap-2 text-slate-300">
                <span>
                  Existing #{c.existing_activity_id}: <strong>{c.existing_type}</strong> ({c.existing_start_utc})
                </span>
                <span className="text-amber-300">
                  Incoming: <strong>{c.incoming_type}</strong> ({c.incoming_start_utc})
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onResolve("overwrite")}
              className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? "Processing..." : "Overwrite Existing Record"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onResolve("skip")}
              className="rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              Skip Duplicate File
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
