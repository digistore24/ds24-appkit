// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// One way to read a request body with a ceiling — for every route that reads
// one.
//
// `request.text()` and `request.json()` buffer whatever arrives before they
// answer, so a size check placed after either has already paid the cost it
// exists to avoid. Three routes had grown their own two-step answer to that
// (`content-length` first, then `Buffer.byteLength` on what arrived — `/api/ipn`,
// `/api/setup`, `/api/setup/media`), and it was half an answer: the announced
// length is a claim by the caller, a chunked request makes none, and the
// measurement came after the read. The other four JSON doors behind a session
// (`/api/chat`, `/api/media/confirm`, `/api/media/upload-url`,
// `/api/community/live`) had no ceiling at all. Found 2026-10-29.
//
// This reads the STREAM and stops the moment the ceiling is crossed — nothing
// past it is buffered, the connection is cancelled, and the caller gets a
// refusal whose shape the route chooses. The announced length is still
// consulted first, because refusing on it costs nothing.
//
// 🚨 Not a parser. It answers bytes-or-refusal; what the bytes mean (form
// fields, JSON, multipart) is the route's business, and `readJsonBody()`
// below is the one convenience for the common case. A route that needs
// `request.formData()` wraps the request with `cappedRequest()` instead, so
// the multipart parser reads through the same ceiling.

/** Why a body was refused. */
export type BodyRefusal = "tooLarge" | "unreadable";

export type BodyResult<T> = { ok: true; value: T } | { ok: false; reason: BodyRefusal };

/**
 * The body as bytes, or a refusal — never more than `maxBytes` of it in memory.
 *
 * `tooLarge` on an announced length over the ceiling, on a stream that crosses
 * it, and on nothing else. `unreadable` is a stream that errored or was
 * already consumed; a route treats it like a malformed body.
 */
export async function readBodyBytes(
  request: Request,
  maxBytes: number,
): Promise<BodyResult<Uint8Array>> {
  const announced = Number(request.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > maxBytes) return { ok: false, reason: "tooLarge" };

  const body = request.body;
  if (!body) return { ok: true, value: new Uint8Array(0) };

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        // Stop pulling. What is already in `chunks` is at most `maxBytes`, and
        // the cancel tells the runtime to drop the rest rather than buffer it.
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "tooLarge" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "unreadable" };
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, value: out };
}

/** The body as UTF-8 text, under the same ceiling. */
export async function readBodyText(request: Request, maxBytes: number): Promise<BodyResult<string>> {
  const bytes = await readBodyBytes(request, maxBytes);
  if (!bytes.ok) return bytes;
  return { ok: true, value: new TextDecoder().decode(bytes.value) };
}

/**
 * The body parsed as JSON, under the ceiling. A body that is not JSON is
 * `unreadable` — the same refusal the route already gives a malformed one, so
 * a stranger cannot tell "too big" from "not JSON" by the shape of the answer
 * unless the route chooses to say so.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult<unknown>> {
  const text = await readBodyText(request, maxBytes);
  if (!text.ok) return text;
  try {
    return { ok: true, value: JSON.parse(text.value) };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

/**
 * The same request with its body replaced by a stream that errors past
 * `maxBytes` — for a route that has to hand the body to `request.formData()`
 * (multipart) and cannot read bytes first. The parser then rejects instead of
 * buffering a payload of the caller's choosing; the route's existing `catch`
 * answers it. The announced length is refused up front, as everywhere else.
 */
export function cappedRequest(request: Request, maxBytes: number): Request | null {
  const announced = Number(request.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > maxBytes) return null;
  const body = request.body;
  if (!body) return request;

  let total = 0;
  const capped = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.byteLength;
        if (total > maxBytes) {
          controller.error(new Error("body too large"));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  // `duplex` is required by the Fetch spec for a streaming body; Node's
  // `Request` type does not declare it yet, hence the cast.
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: capped,
    ...({ duplex: "half" } as object),
  });
}
