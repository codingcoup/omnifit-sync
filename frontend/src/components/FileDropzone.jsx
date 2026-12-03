import React, { useRef, useState } from "react";
import { CheckCircle2, FileUp, UploadCloud } from "lucide-react";
import apiClient from "../api/client";
import ConflictModal from "./ConflictModal";

export default function FileDropzone({ onSyncComplete }) {
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultSummary, setResultSummary] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [pendingFile, setPendingFile] = useState(null);
  const [conflictState, setConflictState] = useState(null);

  const selectEndpointForFile = (filename) => {
    const lower = filename.toLowerCase();
    if (lower.endsWith(".xml") || lower.endsWith(".zip")) {
      return "/api/v1/upload/apple";
    }
    if (lower.endsWith(".fit") || lower.endsWith(".gpx")) {
      return "/api/v1/upload/garmin";
    }
    return null;
  };

  const transmitFile = async (file, conflictMode = "prompt") => {
    const endpoint = selectEndpointForFile(file.name);
    if (!endpoint) {
      setErrorMsg("Unsupported file type. Select .FIT (<=50MB), .GPX (<=25MB), or .XML/.ZIP (<=1GB).");
      return;
    }

    setUploading(true);
    setErrorMsg("");
    if (conflictMode === "prompt") {
      setResultSummary(null);
    }
    setProgress(10);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await apiClient.post(`${endpoint}?conflict_mode=${conflictMode}`, formData, {
        onUploadProgress: (evt) => {
          if (evt.total) {
            setProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setProgress(100);
      setConflictState(null);
      setPendingFile(null);
      setResultSummary(res.data);
      onSyncComplete?.();
    } catch (err) {
      if (err.response?.status === 409) {
        setPendingFile(file);
        setConflictState({
          sourceLabel: file.name,
          message: err.response.data.detail?.message || "Timestamp overlap detected.",
          conflicts: err.response.data.detail?.conflicts || [],
        });
      } else {
        setErrorMsg(err.response?.data?.detail || "Upload failed during telemetry parsing.");
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) transmitFile(file, "prompt");
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          dragActive
            ? "border-emerald-400 bg-emerald-500/10"
            : "border-slate-700 bg-slate-900/70 hover:border-emerald-500/60 hover:bg-slate-900"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".fit,.gpx,.xml,.zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) transmitFile(file, "prompt");
            e.target.value = "";
          }}
        />
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
          <UploadCloud className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-white">
          Drag &amp; drop wearable telemetry files or click to browse
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Routes automatically to JWT-secured FastAPI parsers: Garmin <code>.FIT</code> (&le;50MB), Spatial <code>.GPX</code> (&le;25MB), Apple Health <code>.XML/.ZIP</code> (&le;1GB)
        </p>

        {uploading && (
          <div className="mx-auto mt-4 max-w-md">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-emerald-300">Streaming &amp; normalizing payload ({progress}%)...</p>
          </div>
        )}
      </div>

      <ConflictModal
        conflictState={conflictState}
        busy={uploading}
        onResolve={(resolution) => pendingFile && transmitFile(pendingFile, resolution)}
        onCancel={() => { setConflictState(null); setPendingFile(null); }}
      />

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {resultSummary && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="font-semibold text-white">
                Normalized <code>{resultSummary.filename}</code> via <code>{resultSummary.source_format}</code>
              </p>
              <p className="text-emerald-300">
                Inserted: {resultSummary.inserted_count} | Overwritten: {resultSummary.overwritten_count} | Skipped: {resultSummary.skipped_count} ({resultSummary.bytes_processed.toLocaleString()} bytes)
              </p>
            </div>
          </div>
          <FileUp className="h-4 w-4 text-emerald-400" />
        </div>
      )}
    </div>
  );
}
