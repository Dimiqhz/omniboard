export interface RecordedRequest {
  readonly url: URL;
  readonly init: RequestInit | undefined;
}

type Responder = (url: URL) => Response | Error | Promise<Response | Error>;

/**
 * A `fetch` for CI adapters that never touches the network: it records every call and answers with
 * the responder's `Response`, or throws the `Error` it returns.
 */
export class RecordingFetch {
  readonly requests: RecordedRequest[] = [];

  constructor(private readonly respond: Responder) {}

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    this.requests.push({ url, init });
    const outcome = await this.respond(url);
    if (outcome instanceof Error) throw outcome;
    return outcome;
  };

  /** Returns the value of a header of the n-th request. */
  header(index: number, name: string): string | undefined {
    const headers = this.requests[index]?.init?.headers;
    if (headers === undefined) return undefined;
    return new Headers(headers).get(name) ?? undefined;
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
