import express, { Router } from 'express';
import type { Deps } from '../app';
import { AppError } from '../errors';
import { rankInfo } from '../ranks';
import { safeEqual } from '../security/crypto';
import { batchBody, robloxIdParam } from '../validation';

export function robloxRoutes({ config, db, limiters }: Deps) {
  const r = Router();

  r.use((req, res, next) => {
    if (safeEqual(req.get('x-api-key') ?? '', config.ROBLOX_API_KEY)) return limiters.robloxOk(req, res, next);
    limiters.robloxBad(req, res, () => next(new AppError(401, 'UNAUTHORIZED', 'Chave inválida.')));
  });
  r.use(express.json({ limit: '4kb' }));

  async function lookup(ids: number[]) {
    const found = new Map((await db.usersByRobloxIds(ids)).map((u) => [Number(u.roblox_user_id), u]));
    return ids.map((id) => {
      const user = found.get(id);
      const rank = rankInfo(user?.rank_level ?? 0);
      return {
        robloxUserId: id,
        linked: !!user,
        rankLevel: rank.level,
        rankName: rank.name,
        rankTag: rank.tag,
        updatedAt: user?.updated_at ?? '',
      };
    });
  }

  r.get('/player/:robloxUserId', async (req, res) => {
    const { robloxUserId } = robloxIdParam.parse(req.params);
    const [{ robloxUserId: _omit, ...player }] = await lookup([robloxUserId]);
    res.json(player);
  });

  r.post('/players/batch', async (req, res) => {
    const { robloxUserIds } = batchBody.parse(req.body);
    res.json({ players: await lookup([...new Set(robloxUserIds)]) });
  });

  return r;
}
