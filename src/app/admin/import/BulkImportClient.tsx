"use client";

import { useMemo, useState } from "react";
import { UploadCloud, FileSpreadsheet, CheckCircle2, XCircle, MinusCircle, Loader2 } from "lucide-react";
import { SportIcon } from "@/components/ui/SportIcon";
import { runBulkImport, type ImportRow, type ImportRowResult } from "./actions";
import type { Season } from "@/lib/supabase/types";

const REQUIRED_COLUMNS = ["team_name", "player_name", "position", "jersey_number"];

/** Minimal RFC-4180-ish CSV parser: quoted fields, escaped quotes, CRLF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field); field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

type ParsedFile = { rows: ImportRow[]; error?: string };

function toImportRows(csv: string[][]): ParsedFile {
  if (csv.length < 2) return { rows: [], error: "The file needs a header row plus at least one data row." };
  const header = csv[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) return { rows: [], error: `Missing column(s): ${missing.join(", ")}. Expected: team_name, player_name, position, jersey_number (+ optional photo_url).` };

  const idx = (name: string) => header.indexOf(name);
  const rows = csv.slice(1).map((r) => ({
    team_name: r[idx("team_name")] ?? "",
    player_name: r[idx("player_name")] ?? "",
    position: r[idx("position")] ?? "",
    jersey_number: r[idx("jersey_number")] ?? "",
    photo_url: idx("photo_url") >= 0 ? r[idx("photo_url")] ?? "" : "",
  }));
  return { rows };
}

export function BulkImportClient({ seasons }: { seasons: Season[] }) {
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? "");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [parseError, setParseError] = useState("");
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<{ results: ImportRowResult[]; teamsCreated: string[]; playersCreated: number } | null>(null);
  const [actionError, setActionError] = useState("");

  const teamsInFile = useMemo(
    () => [...new Set(rows.map((r) => r.team_name.trim()).filter(Boolean))],
    [rows]
  );

  const rowProblems = useMemo(
    () =>
      rows.map((r) => {
        if (!r.team_name.trim() || !r.player_name.trim()) return "Missing team or player name";
        const j = parseInt(r.jersey_number, 10);
        if (Number.isNaN(j) || j < 0 || j > 99) return "Bad jersey number";
        return null;
      }),
    [rows]
  );
  const invalidCount = rowProblems.filter(Boolean).length;

  async function handleFile(file: File | null) {
    setReport(null);
    setActionError("");
    setParseError("");
    setRows([]);
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const parsed = toImportRows(parseCsv(text));
    if (parsed.error) setParseError(parsed.error);
    setRows(parsed.rows);
  }

  async function handleImport() {
    setImporting(true);
    setActionError("");
    try {
      const result = await runBulkImport(rows, seasonId);
      if (!result.ok) {
        setActionError(result.error);
      } else {
        setReport(result);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  }

  const season = seasons.find((s) => s.id === seasonId);

  return (
    <div className="space-y-6">
      {/* Step 1: League + file */}
      <div className="bg-zinc-900/70 backdrop-blur-xl rounded-2xl border border-white/10 p-6 space-y-4">
        <div>
          <label className="label">Target League</label>
          {seasons.length === 0 ? (
            <p className="text-sm text-zinc-500">No active leagues. Create one under Seasons first.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {seasons.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSeasonId(s.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-semibold transition-all ${
                    seasonId === s.id
                      ? "bg-fenrix-volt text-black shadow-md shadow-fenrix-volt/25"
                      : "bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  <SportIcon slug={s.sport?.slug} className="h-4 w-4" />
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="label">CSV File</label>
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-white/15 hover:border-fenrix-volt/50 rounded-2xl py-8 cursor-pointer transition-colors">
            <UploadCloud className="h-8 w-8 text-fenrix-volt" />
            <span className="text-sm font-semibold text-zinc-300">
              {fileName || "Click to choose a .csv file"}
            </span>
            <span className="text-xs text-zinc-500">
              Columns: team_name, player_name, position, jersey_number, photo_url (optional)
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        {parseError && (
          <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{parseError}</div>
        )}
      </div>

      {/* Step 2: Preview */}
      {rows.length > 0 && !report && (
        <div className="bg-zinc-900/70 backdrop-blur-xl rounded-2xl border border-white/10 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-fenrix-volt" />
              <span className="text-sm font-bold text-zinc-200">
                Preview — {rows.length} player{rows.length === 1 ? "" : "s"} across {teamsInFile.length} team{teamsInFile.length === 1 ? "" : "s"}
              </span>
              {invalidCount > 0 && (
                <span className="text-xs font-bold text-fenrix-crimson">
                  · {invalidCount} row{invalidCount === 1 ? "" : "s"} with problems
                </span>
              )}
            </div>
            <button
              onClick={handleImport}
              disabled={importing || !seasonId || rows.length === invalidCount}
              className="btn-primary text-sm disabled:opacity-50 gap-2"
            >
              {importing ? (<><Loader2 className="h-4 w-4 animate-spin" /> Importing…</>) : `Confirm Import into ${season?.name ?? "league"}`}
            </button>
          </div>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-zinc-500 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 text-left font-black w-10">#</th>
                  <th className="px-2 py-2.5 text-left font-black">Team</th>
                  <th className="px-2 py-2.5 text-left font-black">Player</th>
                  <th className="px-2 py-2.5 text-left font-black">Pos</th>
                  <th className="px-2 py-2.5 text-left font-black">Jersey</th>
                  <th className="px-2 py-2.5 text-left font-black">Check</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-white/5">
                    <td className="px-4 py-2 text-xs text-zinc-500 tabular-nums">{i + 1}</td>
                    <td className="px-2 py-2 font-semibold">{r.team_name || <em className="text-zinc-600">—</em>}</td>
                    <td className="px-2 py-2">{r.player_name || <em className="text-zinc-600">—</em>}</td>
                    <td className="px-2 py-2 text-xs">{r.position || "—"}</td>
                    <td className="px-2 py-2 tabular-nums text-xs">{r.jersey_number || "—"}</td>
                    <td className="px-2 py-2 text-xs">
                      {rowProblems[i] ? (
                        <span className="text-fenrix-crimson font-semibold">{rowProblems[i]}</span>
                      ) : (
                        <span className="text-emerald-400">OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {actionError && (
        <div className="text-sm text-fenrix-crimson bg-fenrix-crimson/10 rounded-lg px-3 py-2">{actionError}</div>
      )}

      {/* Step 3: Results */}
      {report && (
        <div className="bg-zinc-900/70 backdrop-blur-xl rounded-2xl border border-white/10 overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10">
            <p className="text-sm font-bold text-zinc-200">
              Import finished — {report.playersCreated} player{report.playersCreated === 1 ? "" : "s"} created
              {report.teamsCreated.length > 0 && `, ${report.teamsCreated.length} new team${report.teamsCreated.length === 1 ? "" : "s"} (${report.teamsCreated.join(", ")})`}
            </p>
          </div>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-zinc-500 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 text-left font-black w-10">#</th>
                  <th className="px-2 py-2.5 text-left font-black">Player</th>
                  <th className="px-2 py-2.5 text-left font-black">Team</th>
                  <th className="px-2 py-2.5 text-left font-black">Result</th>
                </tr>
              </thead>
              <tbody className="text-zinc-300">
                {report.results.map((r) => (
                  <tr key={r.row} className="border-t border-white/5">
                    <td className="px-4 py-2 text-xs text-zinc-500 tabular-nums">{r.row}</td>
                    <td className="px-2 py-2 font-semibold">{r.player_name || "—"}</td>
                    <td className="px-2 py-2 text-xs">{r.team_name || "—"}</td>
                    <td className="px-2 py-2 text-xs">
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${
                        r.status === "created" ? "text-emerald-400" : r.status === "skipped" ? "text-zinc-400" : "text-fenrix-crimson"
                      }`}>
                        {r.status === "created" ? <CheckCircle2 className="h-3.5 w-3.5" /> : r.status === "skipped" ? <MinusCircle className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                        {r.message}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
