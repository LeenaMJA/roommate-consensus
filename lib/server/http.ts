/** Only public, static messages may be passed to this exception. */
export class PublicError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export const responseHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

const maxBytes = 32 * 1024

async function readJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new PublicError(415, 'Expected JSON.')
  }

  // Bound both chunked requests and requests without a useful Content-Length.
  const reader = request.body?.getReader()
  if (!reader) throw new PublicError(400, 'Empty request.')
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxBytes) {
      await reader.cancel()
      throw new PublicError(413, 'Request is too large.')
    }
    body += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(body + decoder.decode())
  } catch {
    throw new PublicError(400, 'Invalid JSON.')
  }
}

export function jsonPost(handler: (input: unknown) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      // Accounts require a fixed origin. A no-config demo may be visited at
      // either localhost or 127.0.0.1 even when Next binds to all interfaces.
      const url = new URL(request.url)
      const origin = process.env.APP_ORIGIN
        ? new URL(process.env.APP_ORIGIN).origin
        : url.protocol + '//' + (request.headers.get('host') || url.host)
      if (request.headers.get('origin') !== origin) {
        throw new PublicError(403, 'Please submit this from the app.')
      }
      const result = await handler(await readJson(request))
      return Response.json(result, { headers: responseHeaders })
    } catch (cause) {
      // Never log a body, an auth response or a PostgREST error. All may include secrets.
      const error =
        cause instanceof PublicError
          ? cause
          : new PublicError(503, 'Service unavailable. Please try again.')
      return Response.json({ error: error.message }, { status: error.status, headers: responseHeaders })
    }
  }
}
