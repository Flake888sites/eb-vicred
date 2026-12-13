import { Router, type Response } from 'express';
import type { Deps } from '../app';
import { ensurePanelMessage } from '../discord/panelMessage';
import { syncMemberRoles } from '../discord/roleSync';
import type { Locals } from '../security/middleware';
import { approveBody, emptyBody, pageQuery, rankBody, rejectBody, searchQuery, uuidParam } from '../validation';
import { publicUser } from './me';

export function adminRoutes({ config, db, discord, members, limiters, guards }: Deps) {
  const r = Router();
  r.use(guards.requireUser, guards.requireStaff);
  const write = limiters.staffWrite;

  const actor = (res: Response) => {
    const { session, role, username } = res.locals as Locals;
    return { actorId: session.did, actorName: username, isOwner: role === 'OWNER' };
  };

  r.get('/requests', async (_req, res) => {
    res.json(await db.openRequests());
  });

  r.post('/requests/:id/claim', write, async (req, res) => {
    emptyBody.parse(req.body);
    const a = actor(res);
    res.json(await db.claimRequest(uuidParam.parse(req.params).id, a.actorId, a.actorName));
  });

  r.post('/requests/:id/release', write, async (req, res) => {
    emptyBody.parse(req.body);
    const a = actor(res);
    res.json(await db.releaseRequest(uuidParam.parse(req.params).id, a.actorId, a.isOwner));
  });

  r.post('/requests/:id/approve', write, async (req, res) => {
    const { note } = approveBody.parse(req.body);
    res.json(await db.resolveRequest({ ...actor(res), id: uuidParam.parse(req.params).id, approve: true, note }));
  });

  r.post('/requests/:id/reject', write, async (req, res) => {
    const { reason } = rejectBody.parse(req.body);
    res.json(await db.resolveRequest({ ...actor(res), id: uuidParam.parse(req.params).id, approve: false, note: reason }));
  });

  r.get('/users', async (req, res) => {
    res.json((await db.searchUsers(searchQuery.parse(req.query).q)).map(publicUser));
  });

  r.post('/users/:id/rank', write, async (req, res) => {
    const { id } = uuidParam.parse(req.params);
    const { newRankLevel, reason } = rankBody.parse(req.body);
    const before = await db.userById(id);
    const user = await db.changeRank({ ...actor(res), userId: id, level: newRankLevel, reason });

    let roleSynced = false;
    if (config.SYNC_ON_DEMOTION === 'true' && before && newRankLevel < before.rank_level) {
      // A patente já foi salva; uma falha no Discord não desfaz a alteração.
      try {
        members.forget(user.discord_id);
        const member = await members.getMember(user.discord_id);
        if (member) {
          await syncMemberRoles(discord, config.DISCORD_GUILD_ID, user.discord_id, member.roles, config.rankRoles, newRankLevel);
          roleSynced = true;
        }
      } catch (e) {
        console.error('[admin] sync no rebaixamento:', e instanceof Error ? e.message : e);
      }
    }
    res.json({ ...publicUser(user), roleSynced });
  });

  r.get('/stats', async (_req, res) => {
    res.json(await db.attendantStats());
  });

  r.get('/audit', async (req, res) => {
    res.json(await db.auditLog(pageQuery.parse(req.query).page));
  });

  r.post('/panel-message', guards.requireOwner, write, async (req, res) => {
    emptyBody.parse(req.body);
    res.json({ result: await ensurePanelMessage(discord, config.DISCORD_RANK_CHANNEL_ID, config.DISCORD_CLIENT_ID) });
  });

  // Para conferir TRUST_PROXY_HOPS: "ip" deve ser o seu IP público.
  r.get('/diagnostico-ip', guards.requireOwner, (req, res) => {
    res.json({ ip: req.ip, forwardedFor: req.get('x-forwarded-for') ?? null, trustProxyHops: config.TRUST_PROXY_HOPS });
  });

  return r;
}
