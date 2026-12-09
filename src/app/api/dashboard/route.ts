import { asAppointmentStatus } from "@/lib/appointment-status";
import { NextRequest, NextResponse } from "next/server";
import { buyerById } from "@/lib/buyers";
import { ensureSeeded } from "@/lib/seed";
import { sql } from "@/lib/db";
import { parseMaybeJson } from "@/lib/format";
import { requireViewer } from "@/lib/auth";
import type { BuyerReportContent } from "@/lib/types";
import { measureBuyerAppointments } from "@/lib/report-measurements";
import { REPORT_PENDING_TIMEOUT_MS, REPORT_STATE_PREFIX, scheduleReportRefresh } from "@/lib/reports";
import { insufficientAlignment } from "@/lib/appointment-alignment";
import { describeActivity, type ActivityLine } from "@/lib/activity-timeline";

export const dynamic = "force-dynamic";

// Reserved fictional North American phone numbers for the existing demo requests.
const demoPhones: Record<string, string> = {
  ankit: "416-555-0101",
  victor: "416-555-0102",
  koel: "416-555-0103",
  john: "416-555-0104",
  alex: "416-555-0105",
  greg: "416-555-0106",
  carly: "416-555-0107",
  samantha: "416-555-0108",
};

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const viewer = await requireViewer(req);
  if (viewer instanceof NextResponse) return viewer;

  const users = await sql(
    `select u.id, u.name, u.avatar_color,
       (select count(*)::int from activity_events a where a.user_id = u.id) as event_count,
       (select max(created_at) from activity_events a where a.user_id = u.id) as last_active,
       (select count(*)::int from favourites f where f.user_id = u.id) as favourite_count,
       (select count(*)::int from appointments ap where ap.user_id = u.id) as appointment_count
     from users u
     order by last_active desc nulls last, u.name`,
  );

  const recent = await sql(
    `select a.*, u.name as user_name, l.address as listing_address, l.city as listing_city
     from activity_events a
     join users u on u.id = a.user_id
     left join listings l on l.id = a.listing_id
     order by a.created_at desc
     limit 40`,
  );

  const appointments = await sql(
    `select a.*, u.name as user_name, l.address, l.city, l.list_price,
            br.id as report_id, br.report_json, br.model as report_model
     from appointments a
     join users u on u.id = a.user_id
     join listings l on l.id = a.listing_id
     left join buyer_reports br on br.appointment_id = a.id
     order by a.created_at desc
     limit 20`,
  );

  const buyerReports = await sql(
    `select distinct on (a.user_id)
            a.id, a.user_id, a.listing_id, a.preferred_times, a.created_at,
            a.contact_email, a.contact_phone, a.notes,
            l.address, l.city, l.list_price, l.mls_number, br.id as report_id,
            br.report_json, br.model as report_model, br.created_at as report_created_at,
            narrative.narrative_event_id, narrative.narrative_event_at
     from appointments a
     join listings l on l.id = a.listing_id
     left join buyer_reports br on br.appointment_id = a.id
     left join lateral (
       select max(e.id)::int as narrative_event_id, max(e.created_at) as narrative_event_at
       from activity_events e
       where e.user_id = a.user_id
         and e.event_type not in ('listing_dwell', 'listing_exposure')
         and coalesce(e.payload->>'action', '') <> 'dwell'
         and not (e.event_type = 'map_explore' and e.payload->>'action' = 'drag')
     ) narrative on true
     order by a.user_id, (br.id is not null) desc, a.created_at desc, a.id desc`,
  );

  const perUserRecent = await sql(
    `select distinct on (a.user_id)
        a.user_id, a.event_type, a.payload, a.created_at, a.listing_id, l.address
     from activity_events a
     left join listings l on l.id = a.listing_id
     order by a.user_id, a.created_at desc`,
  );

  const appointmentRows = await sql(
    `select a.id, a.user_id, a.listing_id, a.preferred_times, a.created_at, a.status,
            a.contact_email, a.contact_phone, a.notes, u.name as buyer_name, u.avatar_color,
            l.address, l.city, l.list_price, l.mls_number
     from appointments a
     join users u on u.id = a.user_id
     join listings l on l.id = a.listing_id
     order by a.created_at desc, a.id desc`,
  );
  const appointmentsByUser = new Map<string, { id: string; listingId: string }[]>();
  for (const row of appointmentRows) {
    const buyerId = String(row.user_id);
    const list = appointmentsByUser.get(buyerId) ?? [];
    list.push({ id: String(row.id), listingId: String(row.listing_id) });
    appointmentsByUser.set(buyerId, list);
  }
  const measuredByUser = new Map(await Promise.all([...appointmentsByUser].map(async ([buyerId, items]) => {
    const measured = await measureBuyerAppointments(buyerId, items).catch((error) => {
      console.error("Could not calculate buyer appointment intelligence", error);
      return undefined;
    });
    return [buyerId, measured] as const;
  })));

  const reports = buyerReports.map((r) => {
    const buyerId = String(r.user_id);
    const demoPhone = demoPhones[buyerId];
    const { notes: rawNotes, mls_number: mls, report_created_at, narrative_event_id, narrative_event_at, ...viewing } = r;
    const notes = typeof rawNotes === "string" ? rawNotes.trim() : "";
    const report = parseMaybeJson<BuyerReportContent | null>(r.report_json, null);
    const narrativeId = Number(narrative_event_id) || 0;
    const narrativeAt = narrative_event_at ? new Date(String(narrative_event_at)).getTime() : 0;
    const reportAt = report_created_at ? new Date(String(report_created_at)).getTime() : 0;
    const digested = typeof report?.activity_event_id === "number" ? report.activity_event_id : null;
    const hasNewerActivity = digested == null ? narrativeAt > reportAt + 1_000 : narrativeId > digested;
    if (narrativeId && narrativeAt > 0 && Date.now() - narrativeAt >= 8_000 && hasNewerActivity) {
      scheduleReportRefresh({ appointmentId: String(r.id), userId: buyerId, listingId: String(r.listing_id) });
    }
    const measured = measuredByUser.get(buyerId);
    const alignment = measured?.alignments[String(r.id)] ?? report?.appointment_alignment ?? insufficientAlignment;
    return {
      ...viewing,
      user_id: buyerId,
      report_model: r.report_model ?? null,
      buyer_name: users.find((user) => String(user.id) === buyerId)?.name ?? buyerId,
      avatar_color: users.find((user) => String(user.id) === buyerId)?.avatar_color ?? "#334155",
      appointment_notes: notes && notes !== `I want to book an appointment to view: ${mls}, ${r.address}` ? notes : null,
      contact_email: r.contact_email || (demoPhone ? `${buyerId}@demo.sigmaiq.test` : null),
      contact_phone: r.contact_phone || demoPhone || null,
      appointment_alignment: alignment,
      report_json: report ? {
        ...report,
        measured_signals: measured?.measured_signals ?? (report.measured_signals?.version === 2 ? report.measured_signals : undefined),
        appointment_alignment: alignment,
      } : null,
    };
  });
  const activityRows = await sql(
    `select events.user_id, events.event_type, events.payload, events.created_at, l.address, l.city
     from (
       select e.user_id, e.event_type, e.payload, e.created_at, e.listing_id,
              row_number() over (partition by e.user_id order by e.created_at desc, e.id desc) as n
       from activity_events e
       where e.event_type not in ('listing_dwell', 'listing_exposure', 'map_explore')
         and coalesce(e.payload->>'action', '') <> 'dwell'
     ) events
     left join listings l on l.id = events.listing_id
     where events.n <= 40
     order by events.created_at desc, events.n asc`,
  );
  const activityByUser = new Map<string, ActivityLine[]>();
  for (const row of activityRows) {
    const text = describeActivity({
      event_type: String(row.event_type),
      payload: row.payload,
      address: row.address == null ? null : String(row.address),
      city: row.city == null ? null : String(row.city),
    });
    if (!text) continue;
    const buyerId = String(row.user_id);
    const lines = activityByUser.get(buyerId) ?? [];
    lines.push({ at: new Date(String(row.created_at)).toISOString(), text });
    activityByUser.set(buyerId, lines);
  }
  const reportByUser = new Map(reports.map((report) => [String(report.user_id), report]));
  const ownReports = new Set((await sql<{ appointment_id: string }>(
    "select appointment_id from buyer_reports where report_json is not null",
  )).map((row) => String(row.appointment_id)));
  const reportStates = new Map((await sql<{ key: string; value: string }>(
    "select key, value from app_meta where key like $1",
    [`${REPORT_STATE_PREFIX}%`],
  )).map((row) => [row.key.slice(REPORT_STATE_PREFIX.length), String(row.value)]));
  /** Whether this appointment's own report is being written, failed, or is available. */
  function reportState(appointmentId: string): "ready" | "generating" | "failed" {
    if (ownReports.has(appointmentId)) return "ready";
    const state = reportStates.get(appointmentId);
    if (!state) return "ready";
    if (state.startsWith("failed:")) return "failed";
    const startedAt = Number(state.slice("pending:".length));
    return Date.now() - startedAt < REPORT_PENDING_TIMEOUT_MS ? "generating" : "failed";
  }
  const appointmentViews = appointmentRows.map((row) => {
    const buyerId = String(row.user_id);
    const shared = reportByUser.get(buyerId);
    const notes = typeof row.notes === "string" ? row.notes.trim() : "";
    const placeholder = `I want to book an appointment to view: ${row.mls_number}, ${row.address}`;
    const demoPhone = String(row.id).startsWith("appt-seed-") ? demoPhones[buyerId] : undefined;
    const alignment = measuredByUser.get(buyerId)?.alignments[String(row.id)] ?? insufficientAlignment;
    const state = reportState(String(row.id));
    return {
      id: String(row.id),
      report_state: state,
      user_id: buyerId,
      buyer_name: String(row.buyer_name),
      avatar_color: String(row.avatar_color),
      address: String(row.address),
      city: String(row.city ?? ""),
      list_price: Number(row.list_price),
      preferred_times: String(row.preferred_times ?? ""),
      created_at: String(row.created_at),
      status: asAppointmentStatus(row.status),
      appointment_notes: notes && notes !== placeholder ? notes : null,
      contact_email: row.contact_email || shared?.contact_email || (demoPhone ? `${buyerId}@demo.sigmaiq.test` : null),
      contact_phone: row.contact_phone || shared?.contact_phone || demoPhone || null,
      report_model: shared?.report_model ?? null,
      report_json: state === "ready" && shared?.report_json ? { ...shared.report_json, appointment_alignment: alignment } : null,
      appointment_alignment: alignment,
      activity: activityByUser.get(buyerId) ?? [],
    };
  });
  return NextResponse.json({
    generated_at: new Date().toISOString(),
    users: users.map((user) => {
      const profile = buyerById(String(user.id));
      return {
        ...user,
        headline: profile?.headline ?? "",
        story: profile?.story ?? "",
        budget_label: profile?.budgetLabel ?? "",
      };
    }),
    recent_activity: recent.map((r) => ({
      ...r,
      payload: parseMaybeJson(r.payload, {}),
    })),
    appointments: appointments.map((r) => ({
      ...r,
      report_json: r.report_json ? parseMaybeJson(r.report_json, null) : null,
    })),
    buyer_reports: reports,
    appointment_views: appointmentViews,
    latest_by_user: perUserRecent.map((r) => ({
      ...r,
      payload: parseMaybeJson(r.payload, {}),
    })),
  });
}
