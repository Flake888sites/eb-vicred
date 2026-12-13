import express, { Router } from 'express';
import type { Deps } from '../app';
import { handleInteraction, type Interaction } from '../discord/interactions';
import { createCooldown } from '../security/cooldown';
import { verifyDiscordSignature } from '../security/crypto';

export function interactionRoutes({ config, db, discord, limiters }: Deps) {
  const r = Router();
  const cooldown = createCooldown(10_000);

  // Corpo cru: a assinatura é calculada sobre os bytes exatos.
  r.post('/interactions', express.raw({ type: 'application/json', limit: '32kb' }), (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const valid = verifyDiscordSignature(
      config.DISCORD_PUBLIC_KEY, req.get('x-signature-ed25519'), req.get('x-signature-timestamp'), raw,
    );
    if (!valid) {
      return limiters.interactionsBad(req, res, () => { res.status(401).send('assinatura inválida'); });
    }
    const { response, followUp } = handleInteraction(JSON.parse(raw.toString('utf8')) as Interaction, {
      discord,
      guildId: config.DISCORD_GUILD_ID,
      rankRoles: config.rankRoles,
      siteUrl: config.BASE_URL,
      cooldown,
      findRank: (discordId) => db.userByDiscordId(discordId),
    });
    res.json(response);
    followUp?.().catch((e) => console.error('[bot] resposta:', e instanceof Error ? e.message : e));
  });

  return r;
}
