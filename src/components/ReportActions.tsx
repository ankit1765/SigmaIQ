"use client";

import { Download, Mail, X } from "lucide-react";
import { useRef, useState } from "react";
import { agentDraftUrl, createReportPdf, reportPdfFilename, type ExportReport } from "@/lib/report-export";

const actionStyle = "inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap";

/** Compact icon button with a small label, used in the report header. */
const iconActionStyle = "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap text-slate-600 hover:bg-slate-100 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-teal-600";

export function ReportActions({ report }: { report: ExportReport }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  async function downloadPdf() {
    setExporting(true);
    setError("");
    try {
      const pdf = await createReportPdf(report);
      pdf.save(reportPdfFilename(report.buyer));
    } catch {
      setError("Couldn’t export the PDF. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="shrink-0">
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={downloadPdf}
          disabled={exporting}
          title="Export as PDF"
          aria-label="Export as PDF"
          className={`${iconActionStyle} disabled:opacity-50`}
        >
          <Download size={14} aria-hidden /> {exporting ? "Exporting…" : "Download"}
        </button>
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          title="Email to agent"
          aria-label="Email to agent"
          className={iconActionStyle}
        >
          <Mail size={14} aria-hidden /> Email
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="email-report-title"
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 id="email-report-title" className="text-lg font-semibold">Email report to agent</h3>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded p-1 text-slate-600 hover:bg-slate-100">
            <X size={18} aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Opens a draft in your email app, addressed to you, with a summary of {report.buyer}’s report. To include the full report, export the PDF and attach it to the draft.
        </p>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const recipient = new FormData(event.currentTarget).get("recipient");
            if (typeof recipient !== "string" || !recipient.trim()) return;
            window.location.href = agentDraftUrl(report, recipient);
          }}
        >
          <label className="block text-sm font-medium">
            Your email
            <input
              name="recipient"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="you@example.com"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className={`${actionStyle} border-slate-300 text-slate-700`}>
              Cancel
            </button>
            <button type="submit" className={`${actionStyle} border-teal-700 bg-teal-700 text-white hover:bg-teal-800`}>
              Open email draft
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
