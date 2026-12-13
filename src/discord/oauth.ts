import type { Config } from '../config';

export const discordRedirectUri = (c: Config) => `${c.BASE_URL}/auth/discord/callback`;

export function discordAuthorizeUrl(c: Config, state: string): string {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: c.DISCORD_CLIENT_ID,
    redirect_uri: discordRedirectUri(c),
    response_type: 'code',
    scope: 'identify',
    state,
  }).toString();
  return url.toString();
}

export async function discordIdentity(c: Config, code: string) {
  const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: discordRedirectUri(c),
      client_id: c.DISCORD_CLIENT_ID,
      client_secret: c.DISCORD_CLIENT_SECRET,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) throw new Error(`Discord OAuth: token respondeu ${tokenRes.status}`);
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const meRes = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { authorization: `Bearer ${access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!meRes.ok) throw new Error(`Discord OAuth: /users/@me respondeu ${meRes.status}`);
  const me = (await meRes.json()) as { id: string; username: string; avatar: string | null };
  return { id: me.id, username: me.username, avatar: me.avatar };
}
