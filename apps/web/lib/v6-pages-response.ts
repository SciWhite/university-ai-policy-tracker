import { setImmediate } from "node:timers/promises";
import { jsonPieces } from "./json-pieces";
import type { PublishedV6Package } from "./policy-v6-published";

/** The page exporter splits locales / language / collection / school at depth four.
 * Walk the verified lazy view in that order, keeping each school a single JSON value.
 */
export function v6PagesResponse(data: PublishedV6Package, signal: AbortSignal, headers?: Record<string, string>) {
  const pieces = jsonPieces(data, 4);
  const encoder = new TextEncoder();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      // Even with a fast client, give disconnects and other requests a turn between reads.
      await setImmediate();
      if (cancelled) return;
      signal.throwIfAborted();
      let chunk = "";
      // Batch punctuation and small values, never prefetch the rest of a collection.
      while (chunk.length < 16 * 1024) {
        const next = pieces.next();
        if (next.done) {
          if (chunk) controller.enqueue(encoder.encode(chunk));
          controller.close();
          return;
        }
        chunk += next.value;
      }
      controller.enqueue(encoder.encode(chunk));
    },
    cancel() {
      cancelled = true;
      pieces.return(undefined);
    }
  }, { highWaterMark: 0 });
  // ~700 MB: without this nginx spools the response to a temp file on the host's disk for slow clients.
  return new Response(body, { headers: { "Content-Type": "application/json", "X-Accel-Buffering": "no", ...headers } });
}
