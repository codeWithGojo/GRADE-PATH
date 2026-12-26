/* Talking to GradePath. Every request carries the app's header and, once signed in, the token; the server decides what each person may see or do. */
export class ApiError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } }
export type Transport = (request: { method: string; url: string; headers: Record<string, string>; body?: string; timeout: number }) => Promise<{ status: number; data: unknown }>;
export interface Options { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; timeout?: number; /* This request carries a password, so a 401 means the password was wrong, not that the session ended. */ password?: boolean }
export const NO_CONNECTION = "No connection. Check your internet and try again.";

export function createApi({ base, transport, token, expired, online = () => true, wait = ms => new Promise(r => setTimeout(r, ms)) }: { base: string; transport: Transport; token: () => string | null; expired: () => void; /* False when the phone knows it has no connection, so there is no point trying again. */ online?: () => boolean; wait?: (ms: number) => Promise<unknown> }) {
  const going = new Map<string, Promise<unknown>>();
  async function once(path: string, { method = "GET", body, timeout, password }: Options) {
    const used = token(), headers: Record<string, string> = { Accept: "application/json", "X-GradePath-Client": "mobile" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (used) headers.Authorization = "Bearer " + used;
    let reply;
    try { reply = await transport({ method, url: base + "/api" + path, headers, body: body === undefined ? undefined : JSON.stringify(body), timeout: timeout ?? (method === "GET" ? 20_000 : 45_000) }); }
    catch { throw new ApiError(NO_CONNECTION, 0); }
    let data = reply.data;
    if (typeof data === "string") { try { data = JSON.parse(data); } catch { data = null; } }
    if (reply.status >= 200 && reply.status < 300) {
      if (data === null || typeof data !== "object") throw new ApiError("GradePath sent something the app couldn't read. Try again.", 502); // a hotel or school sign-in page, usually
      return data;
    }
    if (reply.status === 401 && !password && used && used === token()) expired();
    const said = (data as { error?: unknown } | null)?.error;
    throw new ApiError(typeof said === "string" && said ? said : reply.status >= 500 ? "GradePath isn't answering just now. Try again in a moment." : "That didn't work. Try again.", reply.status);
  }
  /* Only reading is repeated by itself. Anything that changes something is sent once, unless its screen knows a repeat is safe. */
  async function patient(path: string, options: Options) {
    for (let turn = 0; ; turn++) {
      try { return await once(path, options); }
      catch (error) { if (turn >= 2 || !online() || ![0, 502, 504].includes((error as ApiError).status)) throw error; await wait(turn ? 2500 : 700); }
    }
  }
  return function api<T>(path: string, options: Options = {}): Promise<T> {
    if ((options.method ?? "GET") !== "GET") return once(path, options) as Promise<T>;
    const key = token() + " " + path, same = going.get(key);
    if (same) return same as Promise<T>;
    const work = patient(path, options).finally(() => going.delete(key));
    going.set(key, work);
    return work as Promise<T>;
  };
}
export type Api = ReturnType<typeof createApi>;
