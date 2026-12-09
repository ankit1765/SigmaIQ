import { withBase } from "@/lib/base-path";
const requested = new Set<string>();
const waiting = new Map<string, Set<number>>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function photoIndexes(urls: Array<string | undefined>) {
  const indexes: number[] = [];
  for (const url of urls) {
    const match = url ? /\/(\d+)\.jpe?g(?:$|\?)/i.exec(url) : null;
    if (match) indexes.push(Number(match[1]));
  }
  return indexes;
}

function flush() {
  const batches = [...waiting];
  waiting.clear();
  for (const [listingId, indexes] of batches) {
    const list = [...indexes];
    void fetch(withBase("/api/photos/describe"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ listingId, indexes: list }),
    }).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
    }).catch(() => {
      for (const index of list) requested.delete(`${listingId}:${index}`);
    });
  }
}

export function describeAppearingPhotos(listingId: string, indexes: number[]) {
  if (!listingId) return;
  const bucket = waiting.get(listingId) ?? new Set<number>();
  let added = false;
  for (const index of indexes) {
    if (!Number.isInteger(index) || index < 0) continue;
    const key = `${listingId}:${index}`;
    if (requested.has(key)) continue;
    requested.add(key);
    bucket.add(index);
    added = true;
  }
  if (!added) return;
  waiting.set(listingId, bucket);
  clearTimeout(timer);
  timer = setTimeout(flush, 350);
}
