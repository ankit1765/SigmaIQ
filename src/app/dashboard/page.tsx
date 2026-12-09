"use client";
import { withBase } from "@/lib/base-path";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Highlighter, Loader2, Mail, PanelLeftClose, PanelLeftOpen, Phone } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ReportActions } from "@/components/ReportActions";
import { BuyerSignalBreakdown } from "@/components/BuyerSignalBreakdown";
import { BuyerActivityLogPanel } from "@/components/BuyerActivityLog";
import { BuyerChat, RichText } from "@/components/BuyerChat";
import {
  APPOINTMENT_STATUSES, APPOINTMENT_STATUS_LABELS, APPOINTMENT_STATUS_PILL, APPOINTMENT_STATUS_TEXT,
  isAppointmentStatus, type AppointmentStatus,
} from "@/lib/appointment-status";
import { ALIGNMENT_LABELS, ALIGNMENT_METHOD, type AppointmentAlignment } from "@/lib/appointment-alignment";
import { money } from "@/lib/format";
import { presentReport, type Insight } from "@/lib/report-presentation";
import { useReportHighlights } from "@/lib/use-report-highlights";
import type { BuyerReportContent } from "@/lib/types";

type Viewing = {
  id: string;
  user_id: string;
  buyer_name: string;
  avatar_color: string;
  address: string;
  city: string;
  list_price: number;
  preferred_times: string;
  created_at: string;
  status: AppointmentStatus;
  report_json: BuyerReportContent | null;
  /** "generating" while the report is being written after a new viewing request. */
  report_state: "ready" | "generating" | "failed";
  report_model: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  appointment_notes: string | null;
  appointment_alignment: AppointmentAlignment;
};
type Dashboard = { appointment_views: Viewing[] };
type ChatNote = { id: string; content: string; created_at: string; updated_at: string | null };

const CHAT_NOTES_ID = "report-chat-notes";
const CHAT_WIDTH_KEY = "sigmaiq.chatWidth";
const CHAT_DEFAULT_WIDTH = 400;
const CHAT_MIN_WIDTH = 320;
const CHAT_MAX_WIDTH = 760;
const REPORT_MIN_WIDTH = 420;

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard>();
  const [selectedId, setSelectedId] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [railMinimized, setRailMinimized] = useState(false);
  const [headerFolded, setHeaderFolded] = useState(false);
  const [notes, setNotes] = useState<ChatNote[]>([]);
  const [chatWidth, setChatWidth] = useState(CHAT_DEFAULT_WIDTH);
  const gridRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery("(min-width: 1024px)");
  const docked = useMediaQuery("(min-width: 1280px)");

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(CHAT_WIDTH_KEY));
    if (Number.isFinite(saved) && saved >= CHAT_MIN_WIDTH) setChatWidth(saved);
  }, []);

  // Below the docking width the chat floats over the report, so it starts closed there.
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1280px)").matches) setChatOpen(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const response = await fetch(withBase("/api/dashboard"), { credentials: "include", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Dashboard unavailable");
        const next: Dashboard = await response.json();
        if (controller.signal.aborted) return;
        setData(next);
        setSelectedId((id) => next.appointment_views.some((viewing) => viewing.id === id) ? id : next.appointment_views[0]?.id);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, 4000);
      }
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const appointments = data?.appointment_views ?? [];
  const viewing = appointments.find((item) => item.id === selectedId);
  const requests = viewing ? appointments.filter((item) => item.user_id === viewing.user_id) : [];
  const reportBuyerId = viewing?.user_id;
  const reportAppointmentId = viewing?.id;
  const highlights = useReportHighlights(documentRef, reportAppointmentId);
  const minimized = railMinimized && wide;
  const chatDocked = docked && chatOpen && !!viewing;
  const railWidth = minimized ? "56px" : chatDocked ? "minmax(250px,300px)" : "minmax(275px,325px)";
  const columns = minimized ? "lg:grid-cols-[56px_minmax(0,1fr)]" : chatDocked ? "lg:grid-cols-[minmax(250px,300px)_minmax(0,1fr)]" : "lg:grid-cols-[minmax(275px,325px)_minmax(0,1fr)]";

  function clampChatWidth(width: number) {
    const total = gridRef.current?.clientWidth ?? 1200;
    const rail = minimized ? 56 : 300;
    const max = Math.max(CHAT_MIN_WIDTH, Math.min(CHAT_MAX_WIDTH, total - rail - 2 * 20 - REPORT_MIN_WIDTH));
    return Math.round(Math.min(max, Math.max(CHAT_MIN_WIDTH, width)));
  }
  function saveChatWidth(width: number) {
    window.localStorage.setItem(CHAT_WIDTH_KEY, String(width));
  }
  function startResize(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = chatWidth;
    let latest = startWidth;
    const move = (moveEvent: globalThis.PointerEvent) => {
      latest = clampChatWidth(startWidth + startX - moveEvent.clientX);
      setChatWidth(latest);
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
      document.body.style.cursor = "";
      saveChatWidth(latest);
    };
    document.body.style.cursor = "col-resize";
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }
  function resizeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 80 : 24;
    const next = event.key === "ArrowLeft" ? chatWidth + step : event.key === "ArrowRight" ? chatWidth - step : event.key === "Home" ? CHAT_DEFAULT_WIDTH : null;
    if (next == null) return;
    event.preventDefault();
    const width = clampChatWidth(next);
    setChatWidth(width);
    saveChatWidth(width);
  }

  useEffect(() => {
    document.getElementById("buyer-report-scroll")?.scrollTo({ top: 0 });
  }, [reportAppointmentId]);

  useEffect(() => {
    setNotes([]);
    if (!reportAppointmentId) return;
    const controller = new AbortController();
    fetch(withBase(`/api/report-notes?appointment_id=${encodeURIComponent(reportAppointmentId)}`), { credentials: "include", cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("unavailable")))
      .then((result: { notes: ChatNote[] }) => setNotes(result.notes))
      .catch(() => undefined);
    return () => controller.abort();
  }, [reportAppointmentId]);

  const openAppointment = useRef<string>(undefined);
  openAppointment.current = reportAppointmentId;

  async function addChatSummary(messages: { role: "user" | "assistant"; content: string }[]) {
    if (!reportBuyerId || !reportAppointmentId) return "Select an appointment first.";
    const appointmentId = reportAppointmentId;
    try {
      const response = await fetch(withBase("/api/report-notes"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: reportBuyerId, appointment_id: appointmentId, messages }),
      });
      const result = await response.json().catch(() => null) as { note?: ChatNote; error?: string } | null;
      if (!response.ok || !result?.note) return result?.error ?? "The summary could not be added right now.";
      const note = result.note;
      // The agent may have opened another appointment while the summary was being written.
      if (openAppointment.current !== appointmentId) return null;
      setNotes([note]);
      window.setTimeout(() => document.getElementById(CHAT_NOTES_ID)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      return null;
    } catch {
      return "The summary could not be added right now.";
    }
  }

  async function changeStatus(id: string, status: AppointmentStatus) {
    const previous = data?.appointment_views.find((item) => item.id === id)?.status;
    const apply = (value: AppointmentStatus) => setData((current) => current && {
      ...current,
      appointment_views: current.appointment_views.map((item) => item.id === id ? { ...item, status: value } : item),
    });
    apply(status);
    const response = await fetch(withBase(`/api/appointments/${encodeURIComponent(id)}`), {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (!response?.ok && previous) apply(previous);
  }

  async function retryReport(id: string) {
    // Show "generating" straight away; the next refresh confirms it.
    setData((current) => current && {
      ...current,
      appointment_views: current.appointment_views.map((item) => item.id === id ? { ...item, report_state: "generating" } : item),
    });
    await fetch(withBase(`/api/appointments/${encodeURIComponent(id)}/report`), { method: "POST", credentials: "include" }).catch(() => null);
  }

  async function removeNotes() {
    if (!reportAppointmentId) return;
    const previous = notes;
    setNotes([]);
    const response = await fetch(withBase(`/api/report-notes?appointment_id=${encodeURIComponent(reportAppointmentId)}`), { method: "DELETE", credentials: "include" }).catch(() => null);
    if (!response?.ok) setNotes(previous);
  }

  return (
    <AppShell variant="admin" fullScreen>
      <div className="flex flex-col lg:min-h-0 lg:flex-1">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Buyer Intelligence</h1>
            <p className="mt-1 text-sm text-slate-600">
              The SigmaIQ Buyer Report provides you with context into your buyer so you can start steps ahead.
            </p>
          </div>
          {data && (
            <span className="inline-flex items-center gap-2 text-xs text-slate-600" role="status">
              <span className={`h-2 w-2 rounded-full ${failed ? "bg-amber-400" : "bg-emerald-400"}`} />
              {failed ? "Reconnecting · showing last update" : "Live updates"}
            </span>
          )}
        </header>
        <div
          ref={gridRef}
          className={`grid items-start gap-3 p-3 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch ${columns}`}
          style={chatDocked ? { gridTemplateColumns: `${railWidth} minmax(0, 1fr) ${clampChatWidth(chatWidth)}px` } : undefined}
        >
          <aside aria-labelledby="appointments-heading" className="min-w-0 rounded-none border border-slate-300 bg-white lg:flex lg:min-h-0 lg:flex-col">
            {minimized ? (
              <>
                <div className="flex shrink-0 justify-center border-b border-slate-200 py-3">
                  <button
                    type="button"
                    onClick={() => setRailMinimized(false)}
                    aria-label="Show appointment list"
                    title="Show appointment list"
                    className="grid size-8 place-items-center rounded-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
                  >
                    <PanelLeftOpen aria-hidden className="size-4" />
                  </button>
                </div>
                <h2 id="appointments-heading" className="sr-only">Upcoming Appointments</h2>
                <ul className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto py-3">
                  {appointments.map((item) => {
                    const active = viewing?.id === item.id;
                    const label = `${item.buyer_name}, ${item.address}${item.city ? `, ${item.city}` : ""} (${APPOINTMENT_STATUS_LABELS[item.status].toLowerCase()})`;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          aria-pressed={active}
                          aria-controls="buyer-report"
                          aria-label={label}
                          title={label}
                          onClick={() => setSelectedId(item.id)}
                          className={`grid size-9 place-items-center rounded-full text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                            active ? "ring-2 ring-teal-600 ring-offset-2 ring-offset-white" : "opacity-70 hover:opacity-100"
                          }`}
                          style={{ backgroundColor: item.avatar_color }}
                        >
                          {item.buyer_name.slice(0, 1)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                  <h2 id="appointments-heading" className="text-sm font-semibold text-slate-900">Upcoming Appointments</h2>
                  <span className="flex items-center gap-2">
                    {data && <span className="text-xs text-slate-500">{appointments.length}</span>}
                    {wide && viewing && (
                      <button
                        type="button"
                        onClick={() => setRailMinimized(true)}
                        aria-label="Minimize appointment list"
                        title="Minimize appointment list"
                        className="grid size-7 place-items-center rounded-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
                      >
                        <PanelLeftClose aria-hidden className="size-4" />
                      </button>
                    )}
                  </span>
                </div>
                {appointments.length ? (
                  <ul className="max-h-[21rem] divide-y divide-slate-200 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
                    {appointments.map((item) => {
                      const active = viewing?.id === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            aria-pressed={active}
                            aria-controls="buyer-report"
                            onClick={() => {
                              setSelectedId(item.id);
                              setRailMinimized(true);
                            }}
                            className={`w-full border-l-[3px] px-3 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 ${
                              active ? "border-teal-600 bg-teal-50" : "border-transparent hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: item.avatar_color }}>
                                {item.buyer_name.slice(0, 1)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-slate-900">{item.buyer_name}</span>
                                <span className="block text-[11px] text-slate-500">
                                  {new Date(item.created_at).toLocaleDateString()} · <span className={`font-semibold ${APPOINTMENT_STATUS_TEXT[item.status]}`}>{APPOINTMENT_STATUS_LABELS[item.status]}</span>
                                </span>
                              </span>
                              {item.report_state === "ready" ? (
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${alignmentStyles[item.appointment_alignment.status]}`}>
                                  {ALIGNMENT_LABELS[item.appointment_alignment.status]}
                                </span>
                              ) : (
                                <ReportStatePill state={item.report_state} />
                              )}
                            </span>
                            <span className="mt-2 block text-xs leading-relaxed text-slate-700">{item.address}{item.city && `, ${item.city}`}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-4 py-5 text-sm text-slate-600" role="status">
                    {failed ? "Couldn’t load appointments. Reconnecting…" : data ? "No appointments yet." : "Loading appointments…"}
                  </p>
                )}
              </>
            )}
          </aside>

          <article id="buyer-report" aria-labelledby="report-heading" className="flex h-[85vh] min-h-0 min-w-0 flex-col overflow-hidden rounded-none border border-slate-300 bg-white text-slate-900 lg:h-full">
            <header id="report-header-details" className={`flex shrink-0 flex-wrap items-start justify-between gap-x-3 gap-y-0.5 border-b border-slate-200 px-4 shadow-sm sm:px-6 ${headerFolded ? "py-1.5" : "py-2"}`}>
              {headerFolded ? (
<div className="flex w-full min-w-0 items-center gap-x-3">
                <button
                  type="button"
                  aria-expanded={false}
                  aria-controls="report-header-details"
                  onClick={() => setHeaderFolded(false)}
                  title="Unfold the report header"
                  className="-ml-1 inline-flex shrink-0 items-center gap-1 rounded-none px-1 text-[11px] font-semibold tracking-wide text-teal-800 uppercase hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <ChevronDown aria-hidden className="size-3.5" />
                  SigmaIQ Buyer Report
                </button>
                <h2 id="report-heading" className="shrink-0 text-sm font-semibold">{viewing?.buyer_name ?? "Buyer report"}</h2>
                {viewing && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
                      {viewing.address}{viewing.city && `, ${viewing.city}`} · {money(viewing.list_price)}
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${APPOINTMENT_STATUS_PILL[viewing.status]}`}>{APPOINTMENT_STATUS_LABELS[viewing.status]}</span>
                  </>
                )}
              </div>
              ) : (
              <>
              <div className="flex w-full min-w-0 items-center gap-x-3">
                <button
                  type="button"
                  aria-expanded={!headerFolded}
                  aria-controls="report-header-details"
                  onClick={() => setHeaderFolded(true)}
                  title="Fold the report header"
                  className="-ml-1 inline-flex shrink-0 items-center gap-1 rounded-none px-1 text-[11px] font-semibold tracking-wide text-teal-800 uppercase hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <ChevronUp aria-hidden className="size-3.5" />
                  SigmaIQ Buyer Report
                </button>
                <h2 id="report-heading" className="shrink-0 text-sm font-semibold">{viewing?.buyer_name ?? "Buyer report"}</h2>
                {viewing && (
                  <span className="flex shrink-0 items-center gap-1">
                    {viewing.contact_email && <ContactIcon kind="email" value={viewing.contact_email} />}
                    {viewing.contact_phone && <ContactIcon kind="phone" value={viewing.contact_phone} />}
                  </span>
                )}
                {viewing && (
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    {viewing.report_state === "ready" && viewing.report_json && (
                      <ReportActions
                        key={viewing.id}
                        report={{
                          buyer: viewing.buyer_name,
                          address: viewing.address,
                          city: viewing.city,
                          price: viewing.list_price,
                          requestedAt: viewing.created_at,
                          demo: viewing.report_model === "synthetic-seed",
                          contactEmail: viewing.contact_email,
                          contactPhone: viewing.contact_phone,
                          appointmentNotes: viewing.appointment_notes,
                          appointmentStatus: APPOINTMENT_STATUS_LABELS[viewing.status],
                          viewings: requests.map((item) => ({
                            address: item.address,
                            city: item.city,
                            requestedAt: item.created_at,
                            notes: item.appointment_notes,
                            status: `${APPOINTMENT_STATUS_LABELS[item.status]}, ${ALIGNMENT_LABELS[item.appointment_alignment.status].toLowerCase()}`,
                            selected: item.id === viewing.id,
                          })),
                          chatNotes: notes.map((note) => ({ at: note.updated_at ?? note.created_at, updated: !!note.updated_at, text: note.content })),
                          report: viewing.report_json,
                        }}
                      />
                    )}
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <span className="sr-only sm:not-sr-only">Appointment Status</span>
                      <select
                        value={viewing.status}
                        onChange={(event) => { if (isAppointmentStatus(event.target.value)) void changeStatus(viewing.id, event.target.value); }}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${APPOINTMENT_STATUS_PILL[viewing.status]}`}
                      >
                        {APPOINTMENT_STATUSES.map((status) => <option key={status} value={status}>{APPOINTMENT_STATUS_LABELS[status]}</option>)}
                      </select>
                    </label>
                  </div>
                )}
              </div>
              {viewing && (
                <div className="flex w-full min-w-0 items-center gap-x-2 text-xs text-slate-600">
                  <span className="min-w-0 truncate" title={`${viewing.address}${viewing.city ? `, ${viewing.city}` : ""}`}>{viewing.address}{viewing.city && `, ${viewing.city}`}</span>
                  <span aria-hidden>·</span>
                  <span className="shrink-0">{money(viewing.list_price)}</span>
                  <span aria-hidden>·</span>
                  <span className="shrink-0">Requested <time dateTime={viewing.created_at}>{new Date(viewing.created_at).toLocaleDateString()}</time></span>
                  {viewing.report_model === "synthetic-seed" && <span className="shrink-0 rounded-none bg-slate-100 px-2 py-0.5">Demo report</span>}
                </div>
              )}
              </>
              )}
            </header>
            {viewing?.report_json && highlights.supported && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-1 text-xs text-slate-600 sm:px-6">
                <span className="flex items-center gap-1.5">
                  <Highlighter aria-hidden className="size-3.5 text-amber-500" />
                  Select text in the report to highlight it. Click a highlight to remove it.
                </span>
                {highlights.count > 0 && (
                  <button type="button" onClick={highlights.clearAll} className="shrink-0 font-medium text-slate-600 underline-offset-2 hover:text-rose-700 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600">
                    Clear {highlights.count} {highlights.count === 1 ? "highlight" : "highlights"}
                  </button>
                )}
              </div>
            )}
            <div
              id="buyer-report-scroll"
              tabIndex={0}
              role="region"
              aria-label="Report document"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-100 p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 sm:p-5"
            >
              <div ref={documentRef} className="mx-auto max-w-[860px] rounded-none bg-white px-5 pb-8 pt-1 shadow-md sm:px-8">
                {viewing ? (
                  <ReportDocument key={viewing.id} viewing={viewing} requests={requests} notes={notes} onRemoveNote={removeNotes} onSelect={setSelectedId} onRetry={retryReport} />
                ) : (
                  <p className="py-8 text-sm text-slate-600">
                    {data ? "Select an appointment to view the buyer’s report." : failed ? "The dashboard is currently unavailable." : "Loading report…"}
                  </p>
                )}
              </div>
            </div>
            {viewing && <BuyerActivityLogPanel key={viewing.user_id} buyerId={viewing.user_id} buyerName={viewing.buyer_name} onOpenChange={setHeaderFolded} />}
          </article>
          {highlights.toolbar}
          {viewing && (() => {
            const chat = (
              <BuyerChat
                key={viewing.id}
                buyerId={viewing.user_id}
                appointmentId={viewing.id}
                buyerName={viewing.buyer_name}
                color={viewing.avatar_color}
                open={chatOpen}
                onOpenChange={setChatOpen}
                docked={docked}
                onAddToReport={addChatSummary}
                knownNotes={notes.length > 0}
              />
            );
            if (!chatDocked) return chat;
            return (
              <div className="relative flex min-h-0 min-w-0 flex-col">
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize report and chat"
                  aria-valuemin={CHAT_MIN_WIDTH}
                  aria-valuemax={CHAT_MAX_WIDTH}
                  aria-valuenow={clampChatWidth(chatWidth)}
                  tabIndex={0}
                  title="Drag to resize · double-click to reset"
                  onPointerDown={startResize}
                  onKeyDown={resizeWithKeyboard}
                  onDoubleClick={() => {
                    setChatWidth(CHAT_DEFAULT_WIDTH);
                    saveChatWidth(CHAT_DEFAULT_WIDTH);
                  }}
                  className="group absolute inset-y-0 -left-4 z-10 flex w-3 cursor-col-resize touch-none items-center justify-center select-none focus-visible:outline-none"
                >
                  <span className="h-16 w-1 rounded-full bg-slate-300 transition-colors group-hover:bg-cyan-400 group-focus-visible:bg-cyan-400 group-active:bg-cyan-400" />
                </div>
                {chat}
              </div>
            );
          })()}
        </div>
      </div>
    </AppShell>
  );
}

const alignmentStyles = {
  aligned: "bg-teal-100 text-teal-900",
  mixed: "bg-amber-100 text-amber-900",
  different: "bg-rose-100 text-rose-900",
  insufficient: "bg-slate-100 text-slate-700",
};

// Grey sub-heading bar that runs edge to edge of the document page.
const SUBHEAD = "-mx-5 bg-slate-100 px-5 py-1.5 text-sm font-semibold text-slate-800 sm:-mx-8 sm:px-8";

function ReportSection({ index, title, anchorId, children }: { index: number; title: string; anchorId?: string; children: ReactNode }) {
  const id = anchorId ?? `report-section-${index}`;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-6 text-sm leading-relaxed first:mt-5">
      <h3 id={`${id}-title`} className="-mx-5 bg-[#28A3B3] px-5 py-2.5 text-lg font-semibold tracking-tight text-white sm:-mx-8 sm:px-8">
        <span className="mr-2 text-white/80">{index}.</span>
        {title}
      </h3>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

/** An email or phone icon that links to the contact and reveals the value on hover or keyboard focus. */
function ContactIcon({ kind, value }: { kind: "email" | "phone"; value: string }) {
  const Icon = kind === "email" ? Mail : Phone;
  return (
    <span className="group relative inline-flex">
      <a
        href={`${kind === "email" ? "mailto" : "tel"}:${value}`}
        aria-label={`${kind === "email" ? "Email" : "Call"} ${value}`}
        className="grid size-6 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600"
      >
        <Icon aria-hidden className="size-3.5" />
      </a>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden w-max max-w-[260px] break-words rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-focus-within:block group-hover:block"
      >
        {value}
      </span>
    </span>
  );
}

function ReportStatePill({ state }: { state: "generating" | "failed" }) {
  return state === "generating" ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">
      <Loader2 aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
      Report generating
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800 ring-1 ring-rose-200">Report failed</span>
  );
}

function ReportDocument({ viewing, requests, notes, onRemoveNote, onSelect, onRetry }: {
  viewing: Viewing;
  requests: Viewing[];
  notes: ChatNote[];
  onRemoveNote: () => void;
  onSelect: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  if (viewing.report_state !== "ready") {
    return (
      <div role="status" className="flex flex-col items-center gap-3 px-4 py-16 text-center">
        {viewing.report_state === "generating" ? (
          <>
            <Loader2 aria-hidden className="size-7 animate-spin text-teal-600 motion-reduce:animate-none" />
            <h3 className="text-lg font-semibold text-slate-900">Report generating</h3>
            <p className="max-w-md text-sm text-slate-600">
              {viewing.buyer_name} requested a viewing of {viewing.address}. The SigmaIQ Buyer Report is being written from their activity and will appear here automatically.
            </p>
          </>
        ) : (
          <>
            <h3 className="text-lg font-semibold text-slate-900">The report could not be generated</h3>
            <p className="max-w-md text-sm text-slate-600">The viewing request is saved. Try generating the report again.</p>
            <button
              type="button"
              onClick={() => onRetry(viewing.id)}
              className="rounded bg-[#28A3B3] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f8795] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              Generate report
            </button>
          </>
        )}
      </div>
    );
  }
  const content = viewing.report_json ? presentReport(viewing.report_json, {
    appointmentNotes: viewing.appointment_notes,
    buyer: viewing.buyer_name,
    address: viewing.address,
    city: viewing.city,
  }) : null;
  const narrative = content?.sections ?? [];
  const core = narrative.filter((section) => section.group === "core");
  const preparation = narrative.filter((section) => section.group === "preparation");
  const context = narrative.filter((section) => section.group === "context");
  const measures = viewing.report_json?.measured_signals;
  const parts: { title: string; body: ReactNode; anchorId?: string }[] = [
    {
      title: "Appointment Details",
      body: (
        <>
          {viewing.appointment_notes && (
            <div>
              <h4 className={`mb-3 ${SUBHEAD}`}>Appointment notes</h4>
              <p className="whitespace-pre-wrap break-words text-slate-800">{viewing.appointment_notes}</p>
            </div>
          )}
          {requests.length > 1 && <ViewingRequests requests={requests} selectedId={viewing.id} onSelect={onSelect} />}
          <AlignmentMarker alignment={viewing.appointment_alignment} address={viewing.address} />
          {preparation.map((section) => <Insights key={section.title} {...section} />)}
        </>
      ),
    },
  ];
  if (content?.overview) {
    parts.push({
      title: "Buyer",
      body: (
        <div>
          <h4 className={`mb-3 ${SUBHEAD}`}>Summary</h4>
          <p className="text-slate-700">{content.overview}</p>
        </div>
      ),
    });
  }
  if (core.length || context.length) {
    parts.push({
      title: "What their activity suggests",
      body: (
        <div className="space-y-4">
          {[...core, ...context].map((section) => <Insights key={section.title} {...section} />)}
        </div>
      ),
    });
  }
  if (measures?.results.length) {
    parts.push({
      title: "Measured buyer signals",
      body: <BuyerSignalBreakdown measures={measures} />,
    });
  }
  if (notes.length) {
    parts.push({
      title: "Chat notes",
      anchorId: CHAT_NOTES_ID,
      body: (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id}>
              <div className={`mb-3 flex items-center justify-between gap-3 ${SUBHEAD}`}>
                <h4 className="text-sm font-semibold">
                  {note.updated_at ? "Updated" : "Added"} <time dateTime={note.updated_at ?? note.created_at}>{new Date(note.updated_at ?? note.created_at).toLocaleString()}</time>
                </h4>
                <button
                  type="button"
                  onClick={onRemoveNote}
                  className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-rose-700 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  Remove
                </button>
              </div>
              <div className="text-slate-800"><RichText text={note.content} /></div>
            </li>
          ))}
        </ul>
      ),
    });
  }

  return (
    <div>
      {parts.map((part, index) => (
        <ReportSection key={part.title} index={index + 1} title={part.title} anchorId={part.anchorId}>{part.body}</ReportSection>
      ))}
      {!viewing.report_json && (
        <p className="py-8 text-sm text-slate-600">A viewing request was submitted, but no report is available yet.</p>
      )}
    </div>
  );
}

function ViewingRequests({ requests, selectedId, onSelect }: {
  requests: Viewing[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const current = requests.find((item) => item.id === selectedId);
  const others = requests.filter((item) => item.id !== selectedId);
  const row = (item: Viewing, selected: boolean) => (
    <li key={item.id}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(item.id)}
        className={`w-full rounded-none px-3 py-2 text-left ${selected ? "bg-teal-50" : "hover:bg-slate-50"}`}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className={`rounded-none px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${selected ? "bg-[#28A3B3] text-white" : "bg-slate-200 text-slate-700"}`}>
            {selected ? "This appointment" : "Other appointment"}
          </span>
          <span className="font-medium text-slate-800">{item.address}{item.city && `, ${item.city}`}</span>
          <span className="text-xs text-slate-500">{new Date(item.created_at).toLocaleDateString()}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${APPOINTMENT_STATUS_PILL[item.status]}`}>{APPOINTMENT_STATUS_LABELS[item.status]}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${alignmentStyles[item.appointment_alignment.status]}`}>
            {ALIGNMENT_LABELS[item.appointment_alignment.status]}
          </span>
        </span>
        {!selected && item.appointment_notes && <span className="mt-1 block text-xs text-slate-600">{item.appointment_notes}</span>}
      </button>
    </li>
  );
  return (
    <section aria-label="Viewing requests" className="text-sm">
      <h4 className={`mb-3 ${SUBHEAD}`}>This appointment</h4>
      {current && <ul>{row(current, true)}</ul>}
      {others.length > 0 && (
        <>
          <h4 className={`mb-3 mt-5 ${SUBHEAD}`}>
            Other appointments from this buyer ({others.length})
          </h4>
          <ul className="space-y-2">{others.map((item) => row(item, false))}</ul>
        </>
      )}
    </section>
  );
}

function AlignmentMarker({ alignment, address }: { alignment: AppointmentAlignment; address: string }) {
  return (
    <section aria-label="Appointment alignment" className="text-sm">
      <div className={`mb-3 flex flex-wrap items-center justify-between gap-2 ${SUBHEAD}`}>
        <h4 className="text-sm font-semibold">Appointment alignment</h4>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${alignmentStyles[alignment.status]}`}>
          {ALIGNMENT_LABELS[alignment.status]}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-600">
        How {address} compares with the preferences observed in the rest of their activity on the Existing Application.
        {alignment.status === "insufficient" && " At least two comparable checks are needed for an overall assessment."}
      </p>
      {alignment.evidence.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-700">
          {alignment.evidence.map(({ label, matches, detail }) => (
            <li key={label}>
              <span className="font-semibold">{label} {matches ? "matches" : "differs"}:</span>{" "}
              {detail.split(/(×\d+ times?)/).map((part, index) =>
                index % 2 ? <strong key={index} className="font-semibold text-slate-900">{part}</strong> : part,
              )}
            </li>
          ))}
        </ul>
      )}
      {alignment.photoOverlap && <p className="mt-2 text-xs leading-relaxed text-slate-600">{alignment.photoOverlap}</p>}
      <details className="mt-2 text-xs leading-relaxed text-slate-600">
        <summary className="w-fit cursor-pointer font-semibold text-teal-800">How this was assessed</summary>
        <p className="mt-1">{ALIGNMENT_METHOD}</p>
        <p className="mt-1">Other opened listings with saved property details: {alignment.comparedListings}.</p>
      </details>
    </section>
  );
}

function Insights({ title, items }: { title: string; items: Insight[] }) {
  return (
    <section>
      <h4 className={`mb-3 ${SUBHEAD}`}>{title}</h4>
      <ul className="list-disc space-y-2 pl-4">
        {items.map((item) => (
          <li key={item.title}>
            <p className="text-slate-800">{item.title}</p>
            {!!item.evidence?.length && (
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[13px] text-slate-600">
                {item.evidence.map((evidence, j) => <li key={j}>{evidence}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
