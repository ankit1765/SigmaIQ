"use client";
import { withBase } from "@/lib/base-path";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, FilePlus2, Loader2, MessageSquareText, SendHorizontal, Square, Trash2, X } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string; failed?: boolean };
type Grounding = { homes: number; returned: number; photos: number; described: number; searches: number; sessions: number };

// Conversations are kept per buyer while the page is open, so switching buyers does not lose them.
const histories = new Map<string, Message[]>();

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>
      : part,
  );
}

/** Small, safe renderer for the paragraphs, bullets and bold text the assistant writes. */
export function RichText({ text }: { text: string }) {
  type Item = { text: string; children: string[] };
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let items: Item[] = [];
  let ordered = false;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(<p key={blocks.length}>{inline(paragraph.join(" "))}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (!items.length) return;
    const List = ordered ? "ol" : "ul";
    blocks.push(
      <List key={blocks.length} className={`space-y-1.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>
        {items.map((item, index) => (
          <li key={index}>
            {inline(item.text)}
            {!!item.children.length && (
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                {item.children.map((child, childIndex) => <li key={childIndex}>{inline(child)}</li>)}
              </ul>
            )}
          </li>
        ))}
      </List>,
    );
    items = [];
  };
  for (const line of text.split("\n")) {
    const bullet = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (bullet) {
      flushParagraph();
      const nested = bullet[1].length >= 2 && items.length > 0;
      if (nested) {
        items[items.length - 1].children.push(bullet[3]);
        continue;
      }
      const isOrdered = bullet[2] != null;
      if (items.length && isOrdered !== ordered) flushList();
      ordered = isOrdered;
      items.push({ text: bullet[3], children: [] });
    } else if (!line.trim()) {
      if (items.length) continue;
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line.trim().replace(/^#{1,4}\s+/, ""));
    }
  }
  flushParagraph();
  flushList();
  return <div className="space-y-2">{blocks}</div>;
}

export function BuyerChat({ buyerId, appointmentId, buyerName, color, open, onOpenChange, docked = false, onAddToReport, knownNotes = false }: {
  buyerId: string;
  /** The appointment whose report this chat sits beside. Each appointment keeps its own conversation. */
  appointmentId: string;
  buyerName: string;
  color: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Render as a panel in the page layout instead of a floating window. */
  docked?: boolean;
  /** Summarises the conversation into the report's notes. Resolves to an error message, or null on success. */
  /** True when the report already has chat notes, so the next summary updates them. */
  knownNotes?: boolean;
  onAddToReport?: (messages: { role: "user" | "assistant"; content: string }[]) => Promise<string | null>;
}) {
  const [messages, setMessages] = useState<Message[]>(() => histories.get(appointmentId) ?? []);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [grounding, setGrounding] = useState<Grounding>();
  const [knowledge, setKnowledge] = useState<string | null>(null);
  const [showKnowledge, setShowKnowledge] = useState(false);
  const [adding, setAdding] = useState(false);
  const summarizedRef = useRef("");
  const [addResult, setAddResult] = useState<{ ok: boolean; text: string }>();
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef(messages);

  const update = useCallback((next: Message[]) => {
    messagesRef.current = next;
    histories.set(appointmentId, next.filter((message) => message.content || message.role === "user"));
    setMessages(next);
  }, [appointmentId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch(withBase(`/api/chat?user_id=${encodeURIComponent(buyerId)}`), { credentials: "include", cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("unavailable")))
      .then((data: { stats: Grounding }) => setGrounding(data.stats))
      .catch(() => undefined);
    inputRef.current?.focus();
    return () => controller.abort();
  }, [open, buyerId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, open, showKnowledge]);

  useEffect(() => {
    if (!open || docked) return;
    const close = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, docked, onOpenChange]);

  async function ask(question: string) {
    const content = question.trim();
    if (!content || busy) return;
    setShowKnowledge(false);
    setAddResult(undefined);
    setDraft("");
    const history = messagesRef.current.filter((message) => !message.failed && message.content);
    update([...history, { role: "user", content }, { role: "assistant", content: "" }]);
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    const patch = (assistant: Message) => update([...messagesRef.current.slice(0, -1), assistant]);
    try {
      const response = await fetch(withBase("/api/chat"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: buyerId, messages: [...history, { role: "user", content }] }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const failure = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(failure?.error ?? "The assistant could not answer right now.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
        patch({ role: "assistant", content: reply });
      }
      reply += decoder.decode();
      patch({ role: "assistant", content: reply.trim() || "I could not produce an answer. Try rephrasing the question." });
    } catch (error) {
      if (controller.signal.aborted) {
        const partial = messagesRef.current.at(-1);
        if (partial && !partial.content) update(messagesRef.current.slice(0, -1));
      } else {
        patch({ role: "assistant", failed: true, content: error instanceof Error && error.message ? error.message : "The assistant could not answer right now." });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void ask(draft);
    }
  }
  async function addToReport() {
    if (!onAddToReport || adding || busy) return;
    const conversation = messagesRef.current.filter((message) => !message.failed && message.content);
    const key = conversation.map((message) => message.content).join("\u0000");
    if (key === summarizedRef.current) {
      setAddResult({ ok: true, text: "The report notes already cover this whole conversation." });
      return;
    }
    const first = !summarizedRef.current && !knownNotes;
    // A new chat with notes already on the report: the earlier notes are folded into the new summary.
    const foldsEarlier = !summarizedRef.current && knownNotes;
    setAdding(true);
    setAddResult(undefined);
    const error = await onAddToReport(conversation.map(({ role, content }) => ({ role, content })));
    setAdding(false);
    if (!error) summarizedRef.current = key;
    setAddResult(error ? { ok: false, text: error } : { ok: true, text: first ? "Summary added to the end of the report as notes." : foldsEarlier ? "Earlier report notes were combined with this chat and updated." : "Report notes updated with the full conversation." });
  }
  function clear() {
    abortRef.current?.abort();
    setAddResult(undefined);
    update([]);
  }
  async function toggleKnowledge() {
    const next = !showKnowledge;
    setShowKnowledge(next);
    if (!next || knowledge) return;
    try {
      const response = await fetch(withBase(`/api/chat?user_id=${encodeURIComponent(buyerId)}&full=1`), { credentials: "include", cache: "no-store" });
      const data = await response.json() as { fingerprint?: string };
      setKnowledge(data.fingerprint ?? "Not available.");
    } catch {
      setKnowledge("Could not load the buyer data.");
    }
  }

  const first = buyerName.split(" ")[0];
  const starters = [
    `What does ${first} care about most?`,
    "Which homes did they come back to, and how long did they look?",
    "Which photos did they study, and what did those photos show?",
    "What should I bring up at the viewing?",
    "How flexible does their search look on price and type?",
  ];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-black/30 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        <MessageSquareText aria-hidden className="size-4" />
        Ask about {first}
      </button>
    );
  }

  return (
    <section
      role={docked ? "complementary" : "dialog"}
      aria-label={`Ask about ${buyerName}`}
      className={docked
        ? "flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-none border border-slate-300 bg-white text-slate-900"
        : "fixed right-4 bottom-4 z-40 flex h-[min(680px,calc(100vh-2rem))] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white text-slate-900 shadow-2xl shadow-black/40"}
    >
      <header className="flex items-start gap-3 border-b border-[#1f8a98] bg-[#28A3B3] px-4 py-3 text-white">
        <span aria-hidden className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold" style={{ backgroundColor: color }}>
          {buyerName.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Ask about {buyerName}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-white/90">
            {grounding
              ? `Grounded in ${plural(grounding.homes, "opened home")}, ${plural(grounding.photos, "enlarged photo")} (${grounding.described} described), ${plural(grounding.searches, "search", "searches")} and ${plural(grounding.sessions, "session")}.`
              : "Grounded in this buyer’s full activity record."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close chat"
          className="rounded p-1 text-white/90 hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
        >
          <X aria-hidden className="size-4" />
        </button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px]">
        <button type="button" onClick={() => void toggleKnowledge()} aria-pressed={showKnowledge} className="font-semibold text-teal-800 underline-offset-2 hover:underline">
          {showKnowledge ? "Back to chat" : "See what the assistant knows"}
        </button>
        {!!messages.length && (
          <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900">
            <Trash2 aria-hidden className="size-3" /> Clear chat
          </button>
        )}
      </div>

      {showKnowledge ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <p className="mb-2 text-xs leading-relaxed text-slate-600">
            This is the complete record the assistant answers from. Contact details are left out.
          </p>
          <pre className="text-[11px] leading-relaxed break-words whitespace-pre-wrap text-slate-800">{knowledge ?? "Loading…"}</pre>
        </div>
      ) : (
        <div role="log" aria-live="polite" aria-label="Conversation" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm leading-relaxed">
          {!messages.length && (
            <div>
              <p className="text-slate-700">
                Ask anything about how {first} has searched and browsed: which homes held their attention, how long they looked, where they came back, and what the photos they studied showed.
              </p>
              <ul className="mt-3 space-y-1.5">
                {starters.map((starter) => (
                  <li key={starter}>
                    <button
                      type="button"
                      onClick={() => void ask(starter)}
                      className="w-full rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2 text-left text-[13px] text-teal-950 hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-teal-700"
                    >
                      {starter}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {messages.map((message, index) => (
            <div key={index} className={message.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2 ${
                  message.role === "user"
                    ? "bg-teal-700 text-white"
                    : message.failed
                      ? "border border-rose-200 bg-rose-50 text-rose-900"
                      : "bg-slate-100 text-slate-900"
                }`}
              >
                {message.role === "user" ? (
                  <p className="break-words whitespace-pre-wrap">{message.content}</p>
                ) : message.content ? (
                  <RichText text={message.content} />
                ) : (
                  <span className="text-slate-500" role="status">Reading {first}’s activity…</span>
                )}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {onAddToReport && !showKnowledge && messages.some((message) => message.role === "assistant" && message.content && !message.failed) && (
        <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
          <button
            type="button"
            onClick={() => void addToReport()}
            title={knownNotes ? "Combines the notes already on the report with this chat" : undefined}
            disabled={adding || busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-[13px] font-semibold text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {adding ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <FilePlus2 aria-hidden className="size-4" />}
            {adding ? "Writing summary…" : knownNotes ? "Update report notes" : "Add summary to report notes"}
          </button>
          {addResult && (
            <p role={addResult.ok ? "status" : "alert"} className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug ${addResult.ok ? "text-teal-800" : "text-rose-700"}`}>
              {addResult.ok && <Check aria-hidden className="mt-px size-3 shrink-0" />}
              {addResult.text}
            </p>
          )}
        </div>
      )}

      <form onSubmit={submit} className="border-t border-slate-200 bg-white p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={2000}
            aria-label={`Question about ${buyerName}`}
            placeholder={`Ask about ${first}…`}
            className="max-h-32 min-h-[2.75rem] flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/30"
          />
          {busy ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop answering"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-700 text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
            >
              <Square aria-hidden className="size-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send question"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-teal-700 text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <SendHorizontal aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[10.5px] leading-snug text-slate-500">
          Answers come only from {first}’s recorded activity and are sent to OpenAI. Contact details are not shared. Check key facts before relying on them.
        </p>
      </form>
    </section>
  );
}
