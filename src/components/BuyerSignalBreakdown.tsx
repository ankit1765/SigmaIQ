"use client";

import { useId, useState } from "react";
import { BUYER_SIGNAL_CATALOG, MAP_ATTRIBUTION, MAP_ATTRIBUTION_URL, type MeasuredSignals } from "@/lib/buyer-signal-catalog";
import { categoryFinding } from "@/lib/signal-findings";
import { readSignal } from "@/lib/signal-reading";

function SignalHelp({ label, method, steps }: { label: string; method: string; steps: string[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  return (
    <div
      className={`relative shrink-0 ${open ? "z-20" : ""}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => { if (!pinned) setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setPinned(false);
          setOpen(false);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setPinned(false);
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={`How ${label} is measured`}
        aria-expanded={open}
        aria-controls={id}
        onFocus={() => setOpen(true)}
        onClick={() => {
          setOpen(!pinned);
          setPinned(!pinned);
        }}
        className="flex size-5 items-center justify-center rounded-full border border-teal-300 bg-teal-50 text-[11px] font-bold text-teal-900 hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        ?
      </button>
      <div id={id} hidden={!open} className="absolute left-0 top-full z-20 w-[min(70vw,26rem)] pt-1">
        <div tabIndex={0} aria-label={`How ${label} is measured`} className="rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-xl">
          <p className="font-semibold text-slate-950">{label}</p>
          {!!steps.length && (
            <>
              <p className="mt-2 font-semibold text-slate-950">How we got this</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4">
                {steps.map((step, index) => <li key={index}>{step}</li>)}
              </ol>
            </>
          )}
          <p className="mt-2 font-semibold text-slate-950">How it is measured</p>
          <p className="mt-1">{method}</p>
        </div>
      </div>
    </div>
  );
}

export function BuyerSignalBreakdown({ measures }: { measures: MeasuredSignals }) {
  const values = new Map(measures.results.map((signal) => [signal.id, signal.value]));
  return (
    <div className="space-y-4">
      {BUYER_SIGNAL_CATALOG.map((category) => {
        return (
          <section key={category.title}>
            <h4 className="-mx-5 mb-3 bg-slate-100 px-5 py-1.5 text-sm font-semibold text-slate-800 sm:-mx-8 sm:px-8">{category.title}</h4>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">{categoryFinding(category.title, values)}</p>
            {category.title === "Location & access" && (
              <a href={MAP_ATTRIBUTION_URL} target="_blank" rel="noreferrer" className="text-xs text-slate-600 underline">
                {MAP_ATTRIBUTION}
              </a>
            )}
            <details className="mt-2">
              <summary className="w-fit cursor-pointer text-xs font-semibold text-teal-800">Show signals</summary>
              <dl className="mt-2 divide-y divide-slate-100">
                {category.signals.map((signal) => {
                  const reading = readSignal(signal.id, values.get(signal.id));
                  const value = reading.preference;
                  return (
                    <div key={signal.id} className="grid gap-0.5 py-2 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] sm:gap-3">
                      <dt className="flex items-start gap-1.5 text-xs font-medium text-slate-900">
                        <SignalHelp label={signal.label} method={signal.method} steps={reading.steps} />
                        <span className="pt-0.5">{signal.label}</span>
                      </dt>
                      <dd className={`whitespace-pre-line break-words text-xs leading-relaxed ${value == null ? "text-slate-500" : "text-slate-700"}`}>
                        {value ?? "Not enough data"}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          </section>
        );
      })}
    </div>
  );
}
