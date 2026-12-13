import { Router, type Request } from 'express';
import type { Deps } from '../app';
import { discordAuthorizeUrl, discordIdentity } from '../discord/oauth';
import { AppError } from '../errors';
import { robloxAuthorizeUrl, robloxIdentity } from '../roblox/oauth';
import { randomToken, safeEqual } from '../security/crypto';

export function authRoutes({ config, db, cookies, members, limiters, guards }: Deps) {
  const r = Router();
  const fail = (code: string) => `/?erro=${encodeURIComponent(code)}`;

  /** Confere o state (uso único) e devolve o code. */
  function readCallback(req: Request, provider: 'discord' | 'roblox') {
    const saved = cookies.getState(req);
    const { code, state } = req.query;
    if (
      !saved || saved.provider !== provider ||
      typeof state !== 'string' || !safeEqual(state, saved.state) ||
      typeof code !== 'string' || code.length > 2000
    ) return null;
    return { code, verifier: saved.verifier };
  }

  r.get('/discord', limiters.auth(), (_req, res) => {
    const state = randomToken();
    cookies.setState(res, { provider: 'discord', state });
    res.redirect(discordAuthorizeUrl(config, state));
  });

  r.get('/discord/callback', limiters.auth(), async (req, res) => {
    const cb = readCallback(req, 'discord');
    cookies.clearState(res);
    if (!cb) return void res.redirect(fail('LOGIN_INVALIDO'));
    try {
      const me = await discordIdentity(config, cb.code);
      members.forget(me.id);
      if (!(await members.getMember(me.id))) return void res.redirect(fail('FORA_DO_SERVIDOR'));
      const user = await db.upsertDiscordUser(me);
      cookies.setSession(res, { uid: user.id, did: me.id }); // Roblox ainda pendente
      res.redirect('/');
    } catch (e) {
      console.error('[auth] discord:', e instanceof Error ? e.message : e);
      res.redirect(fail('FALHA_DISCORD'));
    }
  });

  r.get('/roblox', limiters.auth(), (req, res) => {
    if (!cookies.getSession(req)) return void res.redirect(fail('DISCORD_PRIMEIRO'));
    const state = randomToken();
    const verifier = randomToken(48);
    cookies.setState(res, { provider: 'roblox', state, verifier });
    res.redirect(robloxAuthorizeUrl(config, state, verifier));
  });

  r.get('/roblox/callback', limiters.auth(), async (req, res) => {
    const session = cookies.getSession(req);
    const cb = readCallback(req, 'roblox');
    cookies.clearState(res);
    if (!session || !cb?.verifier) return void res.redirect(fail('LOGIN_INVALIDO'));
    try {
      const roblox = await robloxIdentity(config, cb.code, cb.verifier);
      await db.linkRoblox(session.uid, roblox.id, roblox.username);
      cookies.setSession(res, { uid: session.uid, did: session.did, rid: roblox.id });
      res.redirect('/');
    } catch (e) {
      if (e instanceof AppError) return void res.redirect(fail(e.code));
      console.error('[auth] roblox:', e instanceof Error ? e.message : e);
      res.redirect(fail('FALHA_ROBLOX'));
    }
  });

  r.post('/logout', guards.csrf, (_req, res) => {
    cookies.clearSession(res);
    res.json({ ok: true });
  });

  return r;
}
