const API = 'https://discord.com/api/v10';

export class DiscordError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface DiscordRequest {
  method?: string;
  body?: unknown;
  auditReason?: string;
}

/** Cliente REST mínimo (sem gateway), para gastar pouca memória. */
export function discordClient(botToken: string, fetchFn: typeof fetch = fetch) {
  async function request<T = unknown>(path: string, opts: DiscordRequest = {}, retry = true): Promise<T> {
    const headers: Record<string, string> = {
      authorization: `Bot ${botToken}`,
      'user-agent': 'DiscordBot (https://github.com/eb-vicred, 1.0)',
    };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (opts.auditReason) headers['x-audit-log-reason'] = encodeURIComponent(opts.auditReason);

    const res = await fetchFn(`${API}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 429 && retry) {
      const wait = Number(res.headers.get('retry-after') ?? '1');
      if (wait <= 5) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        return request<T>(path, opts, false);
      }
    }
    if (!res.ok) {
      throw new DiscordError(res.status, `Discord ${opts.method ?? 'GET'} respondeu ${res.status}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  return request;
}

export type Discord = ReturnType<typeof discordClient>;
