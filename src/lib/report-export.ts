import { money } from "./format";
import { presentReport } from "./report-presentation";
import { BUYER_SIGNAL_CATALOG, MAP_ATTRIBUTION, MAP_ATTRIBUTION_URL } from "./buyer-signal-catalog";
import { categoryFinding } from "./signal-findings";
import { readSignal } from "./signal-reading";
import { ALIGNMENT_LABELS } from "./appointment-alignment";
import type { BuyerReportContent } from "./types";

export type ExportReport = {
  buyer: string;
  address: string;
  city: string;
  price: number;
  requestedAt: string;
  demo: boolean;
  contactEmail: string | null;
  contactPhone: string | null;
  appointmentNotes: string | null;
  appointmentStatus?: string;
  viewings?: { address: string; city: string; requestedAt: string; notes: string | null; status: string; selected: boolean }[];
  chatNotes?: { at: string; updated?: boolean; text: string }[];
  report: BuyerReportContent;
};

/** One type scale for the whole document. Helvetica throughout, 1.5 line spacing for body text. */
const PDF = {
  font: "helvetica",
  size: { eyebrow: 8.5, name: 20, section: 13, sub: 11, body: 10, caption: 9 },
  lineHeight: 1.5,
  color: { text: "#0f172a", muted: "#475569", faint: "#64748b", teal: "#28a3b3", tealText: "#0f766e", bar: "#eef2f6", rule: "#cbd5e1" },
  gap: { paragraph: 4, block: 10, section: 16 },
  bulletIndent: 10,
} as const;

/** Standard PDF fonts only cover Latin-1 text, so swap characters they cannot draw. */
function pdfText(value: string) {
  return value
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f]/g, " ")
    .replace(/[\u2010\u2011\u2012\u2212]/g, "-")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u2192/g, "->")
    .replace(/[^\u0009\u000a\u0020-\u007e\u00a1-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/g, "");
}

const pdfDate = (value: string) => new Date(value).toLocaleDateString("en-CA");
const pdfDateTime = (value: string) => pdfText(new Date(value).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }));

export async function createReportPdf(data: ExportReport) {
  const { notes, overview, sections } = presentReport(data.report, data);
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  doc.setProperties({ title: `SigmaIQ Buyer Report – ${data.buyer}`, creator: "SigmaIQ" });
  const margin = 54;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - 2 * margin;
  const bottom = pageHeight - margin - 6;
  let y = margin;

  function ensureRoom(height: number) {
    if (y + height > bottom) {
      doc.addPage();
      y = margin;
    }
  }

  const lineHeight = (size: number) => size * PDF.lineHeight;
  function style(size: number, bold: boolean, color: string) {
    doc.setFont(PDF.font, bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
  }

  type Options = { size?: number; bold?: boolean; muted?: boolean; indent?: number; keepWithNext?: number };

  /** Wrapped paragraph. A bold lead-in ("Label:") may start the first line. */
  function write(text: string, { size = PDF.size.body, bold = false, muted = false, indent = 0, keepWithNext = 0 }: Options = {}, lead = "") {
    const body = pdfText(text ?? "").trim();
    const label = pdfText(lead);
    if (!body && !label) return;
    const color = muted ? PDF.color.muted : PDF.color.text;
    const width = contentWidth - indent;
    const step = lineHeight(size);
    let lines: string[];
    let labelWidth = 0;
    if (label) {
      style(size, true, PDF.color.text);
      labelWidth = doc.getTextWidth(label) + 4;
      style(size, bold, color);
      const first: string[] = doc.splitTextToSize(body, Math.max(40, width - labelWidth));
      const rest = body.slice((first[0] ?? "").length).trim();
      lines = [first[0] ?? "", ...(rest ? (doc.splitTextToSize(rest, width) as string[]) : [])];
    } else {
      style(size, bold, color);
      lines = doc.splitTextToSize(body, width);
    }
    ensureRoom(step * Math.min(lines.length, 2) + keepWithNext);
    lines.forEach((line, index) => {
      ensureRoom(step);
      if (index === 0 && label) {
        style(size, true, PDF.color.text);
        doc.text(label, margin + indent, y + size);
        style(size, bold, color);
        doc.text(line, margin + indent + labelWidth, y + size);
      } else {
        style(size, bold, color);
        doc.text(line, margin + indent, y + size);
      }
      y += step;
    });
  }

  /** Bullet with a hanging indent so wrapped lines align with the text. */
  function bullet(text: string, { size = PDF.size.body, muted = false, indent = 0 }: Options = {}) {
    const body = pdfText(text).trim();
    if (!body) return;
    const step = lineHeight(size);
    const textIndent = indent + PDF.bulletIndent;
    style(size, false, muted ? PDF.color.muted : PDF.color.text);
    const lines: string[] = doc.splitTextToSize(body, contentWidth - textIndent);
    lines.forEach((line, index) => {
      ensureRoom(step);
      style(size, false, muted ? PDF.color.muted : PDF.color.text);
      if (index === 0) doc.text("\u2022", margin + indent + 1, y + size);
      doc.text(line, margin + textIndent, y + size);
      y += step;
    });
  }

  const gap = (points: number) => { y += points; };

  /** Light grey bar used for sub headings, like the report on screen. */
  function subheading(title: string) {
    gap(PDF.gap.block - 2);
    const height = 20;
    ensureRoom(height + lineHeight(PDF.size.body) * 2 + 6);
    doc.setFillColor(PDF.color.bar);
    doc.rect(0, y, pageWidth, height, "F");
    style(PDF.size.sub, true, PDF.color.text);
    doc.text(pdfText(title), margin, y + 14);
    y += height + 6;
  }

  // Header
  style(PDF.size.eyebrow, true, PDF.color.tealText);
  doc.text("SIGMAIQ BUYER REPORT", margin, y + PDF.size.eyebrow, { charSpace: 0.8 });
  y += lineHeight(PDF.size.eyebrow) + 2;
  write(data.buyer, { size: PDF.size.name, bold: true });
  const contact = [data.contactEmail, data.contactPhone].filter(Boolean).join("  |  ");
  if (contact) write(contact, { muted: true });
  write([data.address, data.city].filter(Boolean).join(", "), { bold: true });
  write(
    [money(data.price), `Viewing requested ${pdfDate(data.requestedAt)}`, ...(data.appointmentStatus ? [`Status: ${data.appointmentStatus}`] : []), ...(data.demo ? ["Demo report"] : [])].join("  |  "),
    { muted: true },
  );
  gap(6);
  doc.setDrawColor(PDF.color.rule);
  doc.setLineWidth(0.75);
  doc.line(margin, y, pageWidth - margin, y);
  y += 2;

  let sectionNumber = 1;
  function section(title: string) {
    gap(PDF.gap.section);
    ensureRoom(28 + 20 + lineHeight(PDF.size.body) * 2);
    doc.setFillColor(PDF.color.teal);
    doc.rect(0, y, pageWidth, 26, "F");
    style(PDF.size.section, true, "#ffffff");
    doc.text(`${sectionNumber}. ${pdfText(title)}`, margin, y + 17.5);
    y += 26 + 6;
    sectionNumber += 1;
  }

  section("Appointment Details");
  const alignment = data.report.appointment_alignment;
  if (notes) {
    subheading("Appointment notes");
    write(notes);
  }
  const others = (data.viewings ?? []).filter((viewing) => !viewing.selected);
  if (others.length) {
    subheading("Viewing requests");
    write("Same buyer report. These requests are additional evidence.", { size: PDF.size.caption, muted: true });
    gap(PDF.gap.paragraph);
    for (const viewing of others) {
      bullet(`${[viewing.address, viewing.city].filter(Boolean).join(", ")} - ${pdfDate(viewing.requestedAt)} - ${viewing.status}`);
      if (viewing.notes) bullet(viewing.notes, { muted: true, indent: PDF.bulletIndent });
    }
  }
  if (alignment) {
    subheading(`Appointment alignment: ${ALIGNMENT_LABELS[alignment.status]}`);
    for (const { label, matches, detail } of alignment.evidence) {
      write(detail, {}, `${label} ${matches ? "matches" : "differs"}:`);
      gap(PDF.gap.paragraph - 2);
    }
    if (alignment.photoOverlap) write(alignment.photoOverlap, { muted: true });
  }
  for (const { title, items } of sections.filter((item) => item.group === "preparation")) {
    subheading(title);
    for (const entry of items) {
      bullet(entry.title);
      for (const evidence of entry.evidence ?? []) bullet(evidence, { muted: true, indent: PDF.bulletIndent });
    }
  }

  if (overview) {
    section("Buyer");
    subheading("Summary");
    write(overview);
  }

  const activityRead = sections.filter((item) => item.group !== "preparation");
  if (activityRead.length) {
    section("What their activity suggests");
    for (const { title, items } of activityRead) {
      subheading(title);
      for (const entry of items) {
        if (!entry.evidence?.length) {
          bullet(entry.title);
          continue;
        }
        write(entry.title, { bold: true });
        for (const evidence of entry.evidence) bullet(evidence, { muted: true });
        gap(PDF.gap.paragraph);
      }
    }
  }

  if (data.report.measured_signals?.results.length) {
    const signals = new Map(data.report.measured_signals.results.map(({ id, value }) => [id, value]));
    section("Measured buyer signals");
    for (const category of BUYER_SIGNAL_CATALOG) {
      subheading(category.title);
      write(categoryFinding(category.title, signals));
      if (category.title === "Location & access") {
        gap(PDF.gap.paragraph);
        write(`Approximate straight-line distances, not travel times. ${MAP_ATTRIBUTION} (${MAP_ATTRIBUTION_URL}).`, { size: PDF.size.caption, muted: true });
      }
      gap(PDF.gap.paragraph);
      for (const signal of category.signals) {
        const [first, ...more] = (readSignal(signal.id, signals.get(signal.id)).preference ?? "Not enough data").split("\n").filter((line) => line.trim());
        write(first ?? "Not enough data", {}, `${signal.label}:`);
        for (const line of more) bullet(line, { muted: true, indent: PDF.bulletIndent });
      }
    }
  }

  const chatNotes = data.chatNotes ?? [];
  if (chatNotes.length) {
    section("Chat notes");
    for (const note of chatNotes) {
      subheading(`${note.updated ? "Updated" : "Added"} ${pdfDateTime(note.at)}`);
      for (const line of note.text.split("\n")) {
        const text = line.replace(/\*\*/g, "").trim();
        if (!text) continue;
        const item = /^(?:[-*\u2022]|\d+[.)])\s+(.*)$/.exec(text);
        if (item) bullet(item[1]);
        else write(text);
      }
    }
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    style(PDF.size.caption, false, PDF.color.faint);
    doc.setDrawColor(PDF.color.rule);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);
    doc.text(pdfText(`SigmaIQ Buyer Report - ${data.buyer}`), margin, pageHeight - 22);
    doc.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 22, { align: "right" });
  }
  return doc;
}

export function reportPdfFilename(buyer: string) {
  const slug = buyer.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug ? `${slug}-` : ""}sigmaiq-buyer-report.pdf`;
}

const short = (value: string, limit: number) => {
  const chars = Array.from(value);
  return chars.length > limit ? `${chars.slice(0, limit - 1).join("")}…` : value;
};

export function agentDraftUrl(data: ExportReport, recipient: string) {
  const { notes, overview, sections } = presentReport(data.report, data);
  const subject = `SigmaIQ Buyer Report — ${short(data.buyer, 80)}`;
  const alignment = data.report.appointment_alignment;
  const body = [
    `Buyer: ${short(data.buyer, 80)}${data.demo ? " (demo report)" : ""}`,
    ...(data.contactEmail ? [short(data.contactEmail, 120)] : []),
    ...(data.contactPhone ? [short(data.contactPhone, 40)] : []),
    `Viewing: ${short([data.address, data.city].filter(Boolean).join(", "), 160)}`,
    "",
    ...(notes ? ["Appointment Notes", short(notes, 400), ""] : []),
    ...(alignment ? [`Appointment alignment: ${ALIGNMENT_LABELS[alignment.status]}`, ""] : []),
    ...((data.viewings ?? []).filter((viewing) => !viewing.selected).slice(0, 4).map((viewing) =>
      `Also requested: ${short([viewing.address, viewing.city].filter(Boolean).join(", "), 120)} (${viewing.status})`)),
    ...(overview ? [short(overview, notes ? 140 : 400), ""] : []),
    ...sections.filter((section) => section.group === "core")
      .map((section) => `${section.title}: ${short(section.items[0].title, 200)}`),
  ].join("\r\n");
  return `mailto:${encodeURIComponent(recipient.trim()).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
