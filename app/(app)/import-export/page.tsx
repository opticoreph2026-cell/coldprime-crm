"use client";

import { useState, useRef } from "react";
import type { ImportPreview } from "@/lib/types";
import { PageHeader, Button } from "@/components/ui";

export default function ImportExportPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; errors: { company: string; reason: string }[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreview(null);
      setResult(null);
      setError("");
    }
  };

  const handlePreview = async () => {
    if (!selectedFile) { setError("Please select an Excel file first"); return; }
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("action", "preview");
      const res = await fetch("/api/import", { method: "POST", body: formData });
      const data = await res.json();
      if (data.error) { setError(data.error); return; }
      setPreview(data);
    } catch {
      setError("Failed to preview file");
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!selectedFile) return;
    setImporting(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("action", "import");
      const res = await fetch("/api/import", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok || data.error) { setError(data.error || "Import failed"); return; }
      setResult(data);
      setPreview(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch {
      setError("Failed to import");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="page page-center">
      <PageHeader title="Import / Export" subtitle="Bring your data into Coldprime, or take it out again." />

      {error && <div className="mb-3 bg-[#fdecec] border border-[#fdecec] text-[#970312] px-3 py-2 text-[12px] rounded">{error}</div>}

      {/* IMPORT SECTION */}
      <div className="mb-5 bg-white border border-line rounded p-4">
        <h2 className="text-[13px] font-semibold text-ink mb-2">Import from Excel</h2>
        <p className="text-[12px] text-ink-muted mb-3">
          Select an Excel workbook (.xlsx) to import. The system parses all relevant sheets, merges duplicates, and creates company records.
        </p>
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx" className="flex-1 border border-line rounded bg-white px-2 py-1.5 text-[12px]"
            onChange={handleFileChange}
          />
          <Button variant="secondary" onClick={handlePreview} disabled={loading || !selectedFile}>
            {loading ? "Loading…" : "Preview"}
          </Button>
        </div>

        {preview && (
          <div className="border border-line overflow-hidden rounded">
            <div className="bg-[#fafaf9] px-3 py-2 border-b border-line flex justify-between items-center">
              <div>
                <strong className="text-[12px] text-ink">{preview.filename}</strong>
                <span className="ml-2 text-[11px] text-ink-muted">
                  {preview.validRows} valid / {preview.duplicateRows} duplicates / {preview.errorRows} errors (from {preview.totalRows} total)
                </span>
              </div>
              <Button variant="primary" onClick={handleImport} disabled={importing}>
                {importing ? "Importing…" : "Import Valid Records"}
              </Button>
            </div>
            {preview.sheets.map((sheet) => (
              <div key={sheet.name} className="px-3 py-2 border-b border-[#ecebea]">
                <div className="font-medium text-[12px] text-ink mb-1">{sheet.name} — {sheet.totalRows} rows</div>
                {sheet.headers.length > 0 && (
                  <div className="text-[11px] text-ink-muted mb-1">Columns: {sheet.headers.join(", ")}</div>
                )}
                {sheet.duplicates.length > 0 && (
                  <div className="text-[11px] text-[#a96404]">
                    {sheet.duplicates.length} duplicate rows: {sheet.duplicates.slice(0, 5).join(", ")}{sheet.duplicates.length > 5 ? "…" : ""}
                  </div>
                )}
                {sheet.errors.length > 0 && (
                  <div className="text-[11px] text-[#ba0517]">
                    {sheet.errors.length} errors: {sheet.errors.slice(0, 3).map((e) => `Row ${e.row}: ${e.reason}`).join("; ")}
                  </div>
                )}
                <div className="text-[11px] text-ink-muted mt-1">
                  Sample: {sheet.rows.slice(0, 3).map((r) => r.company).filter(Boolean).join(", ")}
                </div>
              </div>
            ))}
          </div>
        )}

        {result && (
          <div className="mt-3 bg-[#ebf7e6] border border-[#ebf7e6] rounded p-3">
            <div className="font-semibold text-[#2e844a] text-[12px] mb-2">Import Complete</div>
            <div className="text-[12px] text-ink-muted">Imported: {result.imported} companies</div>
            <div className="text-[12px] text-ink-muted">Skipped (duplicates): {result.skipped}</div>
            {result.errors.length > 0 && (
              <div className="mt-2">
                <div className="text-[#ba0517] font-medium text-[11px]">Errors:</div>
                {result.errors.map((e, i) => (
                  <div key={i} className="text-[11px] text-ink-muted">{e.company}: {e.reason}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* EXPORT SECTION */}
      <div className="bg-white border border-line rounded p-4">
        <h2 className="text-[13px] font-semibold text-ink mb-2">Export to Excel</h2>
        <p className="text-[12px] text-ink-muted mb-3">
          Generate professionally formatted Excel files from CRM data.
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/export?type=customers" className="inline-flex items-center gap-1 px-2 py-1.5 text-[12px] text-brand border border-brand-light rounded hover:bg-brand-light no-underline">📊 Export Customer Database</a>
          <a href="/api/export?type=projects" className="inline-flex items-center gap-1 px-2 py-1.5 text-[12px] text-brand border border-brand-light rounded hover:bg-brand-light no-underline">📋 Export Project Report</a>
          <a href="/api/export?type=activities" className="inline-flex items-center gap-1 px-2 py-1.5 text-[12px] text-brand border border-brand-light rounded hover:bg-brand-light no-underline">📞 Export Activity Report</a>
          <a href="/reports" className="inline-flex items-center gap-1 px-2 py-1.5 text-[12px] text-brand border border-brand-light rounded hover:bg-brand-light no-underline">📈 Weekly Accomplishment Report</a>
        </div>
      </div>
    </div>
  );
}
