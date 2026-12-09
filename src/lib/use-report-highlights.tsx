"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Highlighter, Eraser } from "lucide-react";

/**
 * Lets the agent mark sentences in the report document.
 *
 * Highlights are painted with the CSS Custom Highlight API, so the report's own DOM is never changed
 * and React can keep re-rendering it. Each highlight is stored as the quoted text plus a little text
 * before and after it. When the document renders again the quote is found again and re-painted.
 */

const NAME = "report-highlight";
const CONTEXT = 40;
const MAX_QUOTE = 1500;
const storageKey = (buyerId: string) => `sigmaiq.highlights.v1.${buyerId}`;

type Stored = { id: string; quote: string; before: string; after: string };
type Resolved = { id: string; start: number; end: number };
type Toolbar = { x: number; y: number; add?: { start: number; end: number }; remove: string[] };

type TextIndex = { nodes: { node: Text; start: number }[]; text: string };
type HighlightCtor = new (...ranges: Range[]) => object;
type HighlightRegistry = { set(name: string, value: object): void; delete(name: string): void };

function registry(): HighlightRegistry | undefined {
  const css = (typeof CSS !== "undefined" ? CSS : undefined) as (typeof CSS & { highlights?: HighlightRegistry }) | undefined;
  return css?.highlights;
}
function highlightCtor(): HighlightCtor | undefined {
  return (globalThis as { Highlight?: HighlightCtor }).Highlight;
}

function buildIndex(root: HTMLElement): TextIndex {
  const nodes: TextIndex["nodes"] = [];
  let text = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.parentElement?.closest("script,style,[data-no-highlight],[role='tooltip']")
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = (node as Text).data;
    if (!value) continue;
    nodes.push({ node: node as Text, start: text.length });
    text += value;
  }
  return { nodes, text };
}

/** Position in the concatenated text for a DOM point. */
function globalOffset(index: TextIndex, container: Node, offset: number) {
  if (container.nodeType === Node.TEXT_NODE) {
    const entry = index.nodes.find((item) => item.node === container);
    if (entry) return entry.start + offset;
  }
  const point = document.createRange();
  point.setStart(container, offset);
  point.collapse(true);
  for (const entry of index.nodes) if (point.comparePoint(entry.node, 0) >= 0) return entry.start;
  return index.text.length;
}

function rangeFor(index: TextIndex, start: number, end: number) {
  const first = index.nodes.find((item) => start >= item.start && start < item.start + item.node.length);
  const last = index.nodes.find((item) => end > item.start && end <= item.start + item.node.length);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, start - first.start);
  range.setEnd(last.node, end - last.start);
  return range;
}

const commonSuffix = (a: string, b: string) => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
};
const commonPrefix = (a: string, b: string) => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
};

/** Finds the stored quote again, preferring the occurrence whose surrounding text matches best. */
function locate(index: TextIndex, item: Stored): Resolved | null {
  let best: { start: number; score: number } | null = null;
  for (let at = index.text.indexOf(item.quote); at !== -1; at = index.text.indexOf(item.quote, at + 1)) {
    const score = commonSuffix(index.text.slice(Math.max(0, at - CONTEXT), at), item.before)
      + commonPrefix(index.text.slice(at + item.quote.length, at + item.quote.length + CONTEXT), item.after);
    if (!best || score > best.score) best = { start: at, score };
  }
  return best ? { id: item.id, start: best.start, end: best.start + item.quote.length } : null;
}

function load(buyerId: string): Stored[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey(buyerId)) ?? "[]") as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is Stored => !!item && typeof item.id === "string" && typeof item.quote === "string"
        && typeof item.before === "string" && typeof item.after === "string")
      : [];
  } catch {
    return [];
  }
}

/** The trimmed span of the current selection inside `root`, as offsets into the concatenated text. */
function selectionSpan(root: HTMLElement, index: TextIndex) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  let start = globalOffset(index, range.startContainer, range.startOffset);
  let end = globalOffset(index, range.endContainer, range.endOffset);
  while (start < end && /\s/.test(index.text[start])) start++;
  while (end > start && /\s/.test(index.text[end - 1])) end--;
  return end - start >= 2 && end - start <= MAX_QUOTE ? { start, end, range } : null;
}

export function useReportHighlights(containerRef: RefObject<HTMLElement | null>, buyerId: string | undefined) {
  const [supported, setSupported] = useState(false);
  const [stored, setStored] = useState<Stored[]>([]);
  const [toolbar, setToolbar] = useState<Toolbar>();
  const resolvedRef = useRef<Resolved[]>([]);
  const storedRef = useRef<Stored[]>([]);
  storedRef.current = stored;

  useEffect(() => {
    const ok = !!registry() && !!highlightCtor();
    setSupported(ok);
    if (!ok) return;
    // Added at runtime: the CSS build step does not know the ::highlight() pseudo-element.
    const style = document.createElement("style");
    style.textContent = `::highlight(${NAME}) { background-color: #fde047; color: #0f172a; }`;
    document.head.append(style);
    return () => style.remove();
  }, []);

  useEffect(() => {
    setToolbar(undefined);
    setStored(buyerId ? load(buyerId) : []);
  }, [buyerId]);

  const save = useCallback((next: Stored[]) => {
    setStored(next);
    storedRef.current = next;
    if (buyerId) window.localStorage.setItem(storageKey(buyerId), JSON.stringify(next));
  }, [buyerId]);

  const paint = useCallback(() => {
    const root = containerRef.current;
    const highlights = registry();
    const Ctor = highlightCtor();
    if (!root || !highlights || !Ctor) return;
    const index = buildIndex(root);
    const resolved: Resolved[] = [];
    const ranges: Range[] = [];
    for (const item of storedRef.current) {
      const found = locate(index, item);
      const range = found && rangeFor(index, found.start, found.end);
      if (found && range) {
        resolved.push(found);
        ranges.push(range);
      }
    }
    resolvedRef.current = resolved;
    if (ranges.length) highlights.set(NAME, new Ctor(...ranges));
    else highlights.delete(NAME);
  }, [containerRef]);

  // Repaint when the stored highlights change and whenever the report re-renders.
  useEffect(() => {
    if (!supported) return;
    paint();
    const root = containerRef.current;
    if (!root) return;
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      registry()?.delete(NAME);
    };
  }, [supported, stored, paint, containerRef]);

  const addHighlight = useCallback((start: number, end: number) => {
    const root = containerRef.current;
    if (!root) return;
    const index = buildIndex(root);
    // A new highlight that touches old ones replaces them, so the page never shows overlapping marks.
    const touching = resolvedRef.current.filter((item) => item.start <= end && item.end >= start);
    const from = Math.min(start, ...touching.map((item) => item.start));
    const to = Math.max(end, ...touching.map((item) => item.end));
    const quote = index.text.slice(from, to);
    if (!quote.trim()) return;
    const drop = new Set(touching.map((item) => item.id));
    save([
      ...storedRef.current.filter((item) => !drop.has(item.id)),
      { id: crypto.randomUUID(), quote, before: index.text.slice(Math.max(0, from - CONTEXT), from), after: index.text.slice(to, to + CONTEXT) },
    ]);
    window.getSelection()?.removeAllRanges();
    setToolbar(undefined);
  }, [containerRef, save]);

  const removeHighlights = useCallback((ids: string[]) => {
    const drop = new Set(ids);
    save(storedRef.current.filter((item) => !drop.has(item.id)));
    window.getSelection()?.removeAllRanges();
    setToolbar(undefined);
  }, [save]);

  /** Shows the toolbar for the current text selection, or for a click on an existing highlight. */
  const inspect = useCallback((point?: { x: number; y: number }) => {
    const root = containerRef.current;
    if (!root || !supported) return;
    const selection = window.getSelection();
    const index = buildIndex(root);
    if (selection && selection.rangeCount && !selection.isCollapsed) {
      const span = selectionSpan(root, index);
      if (!span) return setToolbar(undefined);
      const { start, end } = span;
      const rect = span.range.getBoundingClientRect();
      const touching = resolvedRef.current.filter((item) => item.start < end && item.end > start).map((item) => item.id);
      setToolbar({ x: rect.left + rect.width / 2, y: rect.top, add: { start, end }, remove: touching });
      return;
    }
    if (!point) return setToolbar(undefined);
    const doc = document as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    const caret = doc.caretPositionFromPoint?.(point.x, point.y);
    const node = caret?.offsetNode ?? doc.caretRangeFromPoint?.(point.x, point.y)?.startContainer;
    const offset = caret?.offset ?? doc.caretRangeFromPoint?.(point.x, point.y)?.startOffset ?? 0;
    if (!node || !root.contains(node)) return setToolbar(undefined);
    const at = globalOffset(index, node, offset);
    const hit = resolvedRef.current.find((item) => at >= item.start && at <= item.end);
    // Only react when the pointer is really over the painted text, not in the gap beside it.
    const over = hit && (() => {
      const range = rangeFor(index, hit.start, hit.end);
      return range && [...range.getClientRects()].some((rect) =>
        point.x >= rect.left - 1 && point.x <= rect.right + 1 && point.y >= rect.top - 1 && point.y <= rect.bottom + 1);
    })();
    setToolbar(hit && over ? { x: point.x, y: point.y - 8, remove: [hit.id] } : undefined);
  }, [containerRef, supported]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !supported) return;
    const onMouseUp = (event: MouseEvent) => {
      const point = { x: event.clientX, y: event.clientY };
      window.setTimeout(() => inspect(point), 0);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Escape") return setToolbar(undefined);
      if (event.shiftKey || event.key.startsWith("Arrow")) inspect();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "h") {
        event.preventDefault();
        const span = selectionSpan(root, buildIndex(root));
        if (span) addHighlight(span.start, span.end);
      }
    };
    const dismiss = () => setToolbar(undefined);
    root.addEventListener("mouseup", onMouseUp);
    root.addEventListener("keyup", onKeyUp);
    root.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      root.removeEventListener("mouseup", onMouseUp);
      root.removeEventListener("keyup", onKeyUp);
      root.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [containerRef, supported, inspect, addHighlight]);

  let toolbarUi: ReactNode = null;
  if (toolbar && supported) {
    const left = Math.min(Math.max(toolbar.x, 90), window.innerWidth - 90);
    const top = toolbar.y < 52 ? toolbar.y + 28 : toolbar.y - 44;
    const button = "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-300";
    toolbarUi = (
      <div
        role="toolbar"
        aria-label="Highlight tools"
        data-no-highlight
        style={{ position: "fixed", left, top, transform: "translateX(-50%)" }}
        className="z-50 flex items-center gap-1 rounded-lg bg-slate-900 p-1 text-white shadow-lg ring-1 ring-black/20"
        onMouseDown={(event) => event.preventDefault()}
      >
        {toolbar.add && (
          <button type="button" onClick={() => addHighlight(toolbar.add!.start, toolbar.add!.end)} className={`${button} hover:bg-slate-700`}>
            <Highlighter aria-hidden className="size-3.5 text-amber-300" /> Highlight
          </button>
        )}
        {toolbar.remove.length > 0 && (
          <button type="button" onClick={() => removeHighlights(toolbar.remove)} className={`${button} hover:bg-slate-700`}>
            <Eraser aria-hidden className="size-3.5 text-slate-300" /> Remove highlight
          </button>
        )}
      </div>
    );
  }

  return {
    supported,
    count: stored.length,
    clearAll: () => removeHighlights(storedRef.current.map((item) => item.id)),
    toolbar: toolbarUi,
  };
}
