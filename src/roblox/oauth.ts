import type { Config } from '../config';
import { pkceChallenge } from '../security/crypto';

const BASE = 'https://apis.roblox.com/oauth/v1';
export const robloxRedirectUri = (c: Config) => `${c.BASE_URL}/auth/roblox/callback`;

export function robloxAuthorizeUrl(c: Config, state: string, verifier: string): string {
  const url = new URL(`${BASE}/authorize`);
  url.search = new URLSearchParams({
    client_id: c.ROBLOX_CLIENT_ID,
    redirect_uri: robloxRedirectUri(c),
    response_type: 'code',
    scope: 'openid profile',
    state,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function robloxIdentity(c: Config, code: string, verifier: string) {
  const tokenRes = await fetch(`${BASE}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: c.ROBLOX_CLIENT_ID,
      client_secret: c.ROBLOX_CLIENT_SECRET,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) throw new Error(`Roblox OAuth: token respondeu ${tokenRes.status}`);
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const infoRes = await fetch(`${BASE}/userinfo`, {
    headers: { authorization: `Bearer ${access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!infoRes.ok) throw new Error(`Roblox OAuth: userinfo respondeu ${infoRes.status}`);
  const info = (await infoRes.json()) as { sub?: string; preferred_username?: string };

  const id = Number(info.sub);
  if (!Number.isSafeInteger(id) || id <= 0 || !info.preferred_username) {
    throw new Error('Roblox OAuth: resposta sem id ou username');
  }
  return { id, username: info.preferred_username };
}
