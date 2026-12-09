import type { BuyerReportContent } from "./types";

export type Insight = { title: string; evidence?: string[] };

type Section = {
  group: "core" | "context" | "preparation" | "timeline";
  title: string;
  items: Insight[];
};

type Context = {
  appointmentNotes: string | null;
  buyer: string;
  address: string;
  city: string;
};

function key(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function evidenceKey(text: string) {
  return key(text.replace(/^buyer[’']s viewing note:\s*/iu, ""));
}

export function timelineDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function presentReport(report: BuyerReportContent, context: Context) {
  const notes = context.appointmentNotes?.trim() || null;
  const seenEvidence = new Set(notes ? [key(notes)] : []);
  const byTitle = new Map<string, Insight>();
  const sections: Section[] = [];

  function add(
    group: Section["group"],
    title: string,
    entries: Insight[] = [],
    onlyNewEvidence = false,
  ) {
    const items: Insight[] = [];
    for (const entry of entries) {
      const text = entry.title?.trim();
      if (!text) continue;
      const id = key(text);
      if (!id || id === (notes ? key(notes) : "")) continue;
      const evidence = (entry.evidence ?? []).filter((line) => {
        const id = evidenceKey(line);
        if (!id || id === key(text) || seenEvidence.has(id)) return false;
        seenEvidence.add(id);
        return true;
      });
      const previous = byTitle.get(id);
      if (previous) {
        previous.evidence?.push(...evidence);
      } else if (!onlyNewEvidence || evidence.length) {
        const item = { title: text, evidence };
        byTitle.set(id, item);
        items.push(item);
      }
    }
    if (items.length) sections.push({ group, title, items });
  }

  add("core", "What they appear to prefer", [
    ...(report.preferences ?? []).map((p) => ({ title: p.item, evidence: p.evidence })),
    ...(report.buyer_tendencies ?? []).map((p) => ({ title: p.tendency, evidence: p.evidence })),
  ]);
  const cadence = report.measured_signals?.cadence?.trim();
  if (cadence) {
    add("context", "Urgency", cadence.split(/(?<=[.!?])\s+/u).map((title) => ({ title })));
  }
  add("context", "Potential concerns", report.objections_or_concerns
    ?.filter((p) => key(p.concern) !== "items to verify in person not confirmed objections")
    .map((p) => ({ title: p.concern, evidence: p.evidence })));
  add("preparation", "Questions and talking points", [
    ...(report.likely_questions ?? []).map((title) => ({ title })),
    ...(report.suggested_talking_points ?? []).map((p) => ({ title: p.point, evidence: p.evidence })),
  ]);
  add("context", "Additional engagement signals", report.engagement_signals?.map((p) => ({ title: p.signal, evidence: p.evidence })), true);

  const boilerplate = [
    `${context.buyer} requested a viewing of ${context.address} in ${context.city}`,
    `${context.buyer} requested a viewing of ${context.address}`,
  ].map(key);
  const overlap = new Set([...byTitle.keys(), ...seenEvidence, ...boilerplate]);
  const overview = [report.buyer_profile, report.summary]
    .flatMap((text) => (text || "").trim().split(/(?<=[.!?])\s+/u))
    .filter((sentence) => {
      const id = key(sentence.replace(/^at the viewing, confirm:\s*/iu, ""));
      if (!id || overlap.has(id)) return false;
      overlap.add(id);
      return true;
    }).join(" ");

  const order: Section["group"][] = ["core", "preparation", "context", "timeline"];
  return { notes, overview, sections: order.flatMap((group) => sections.filter((s) => s.group === group)) };
}
