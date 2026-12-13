import { Router } from 'express';
import type { Deps } from '../app';
import type { User } from '../db';
import { AppError } from '../errors';
import { rankInfo, RANKS } from '../ranks';
import { emptyBody, searchQuery, uuidParam } from '../validation';

export const publicUser = (u: User) => ({
  id: u.id,
  discordUsername: u.discord_username,
  robloxUsername: u.roblox_username,
  rankLevel: u.rank_level,
  rankName: rankInfo(u.rank_level).name,
  rankTag: rankInfo(u.rank_level).tag,
  enlistedAt: u.enlisted_at,
});

export function meRoutes({ config, db, cookies, members, limiters, guards }: Deps) {
  const r = Router();

  // Única rota que responde a quem ainda não terminou o login: diz em que passo está.
  r.get('/me', async (req, res) => {
    const session = cookies.getSession(req);
    const base = { ranks: RANKS, inviteUrl: config.DISCORD_INVITE_URL, attendantMaxRank: config.ATTENDANT_MAX_RANK };
    const user = session ? await db.userById(session.uid) : null;
    if (!session || !user) return void res.json({ ...base, step: 'discord' });

    const avatar = user.discord_avatar
      ? `https://cdn.discordapp.com/avatars/${user.discord_id}/${user.discord_avatar}.png?size=96`
      : null;
    if (!session.rid) {
      return void res.json({ ...base, step: 'roblox', user: { discordUsername: user.discord_username, avatar } });
    }
    const role = await members.getMember(session.did).then(members.roleOf, () => 'USER' as const);
    res.json({ ...base, step: 'ready', role, user: { ...publicUser(user), avatar }, request: await db.latestRequest(user.id) });
  });

  r.post('/enlistment', guards.requireUser, limiters.enlist, async (req, res) => {
    emptyBody.parse(req.body);
    const member = await members.getMember(res.locals.session.did);
    if (!member) throw new AppError(403, 'NOT_IN_GUILD', 'Entre no servidor do Discord primeiro.');
    res.status(201).json(await db.createEnlistment(res.locals.session.uid));
  });

  r.get('/players/search', guards.requireUser, async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    res.json((await db.searchUsers(q)).map(publicUser));
  });

  // Histórico público: só promoções. Motivos e punições ficam no painel.
  r.get('/players/:id/history', guards.requireUser, async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    res.json(await db.promotions(id));
  });

  return r;
}
