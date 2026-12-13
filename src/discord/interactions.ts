import { rankInfo, type RankRoleIds } from '../ranks';
import { syncMemberRoles } from './roleSync';
import { DiscordError, type Discord } from './rest';

export const SYNC_BUTTON_ID = 'eb:sync_rank';
const EPHEMERAL = 64;

export interface Interaction {
  type: number;
  token: string;
  application_id: string;
  guild_id?: string;
  data?: { custom_id?: string };
  member?: { user: { id: string }; roles: string[] };
}

export interface InteractionDeps {
  discord: Discord;
  guildId: string;
  rankRoles: RankRoleIds;
  siteUrl: string;
  cooldown: (key: string) => number;
  findRank: (discordId: string) => Promise<{ rank_level: number; roblox_user_id: number | null } | null>;
}

const privateReply = (content: string) => ({
  type: 4,
  data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
});

/**
 * Responde na hora (o Discord exige menos de 3 s) e devolve, se houver,
 * o trabalho que continua depois da resposta.
 */
export function handleInteraction(i: Interaction, deps: InteractionDeps) {
  if (i.type === 1) return { response: { type: 1 } }; // PING de verificação
  if (i.type !== 3 || i.data?.custom_id !== SYNC_BUTTON_ID || i.guild_id !== deps.guildId || !i.member) {
    return { response: privateReply('Ação não reconhecida.') };
  }
  const discordId = i.member.user.id;
  const wait = deps.cooldown(discordId);
  if (wait) return { response: privateReply(`Aguarde ${wait}s para clicar de novo.`) };

  const roles = i.member.roles;
  return {
    response: { type: 5, data: { flags: EPHEMERAL } }, // "pensando...", visível só para quem clicou
    followUp: async () => {
      const content = await syncForUser(discordId, roles, deps).catch((e) => {
        console.error('[bot] falha ao sincronizar:', e instanceof Error ? e.message : e);
        return e instanceof DiscordError && e.status === 403
          ? 'Não tenho permissão para mudar seu cargo. Avise o Comando: o cargo do bot precisa estar acima dos cargos de patente.'
          : 'Não consegui sincronizar agora. Tente novamente em instantes.';
      });
      await deps.discord(`/webhooks/${i.application_id}/${i.token}/messages/@original`, {
        method: 'PATCH',
        body: { content, allowed_mentions: { parse: [] } },
      });
    },
  };
}

async function syncForUser(discordId: string, roles: string[], deps: InteractionDeps): Promise<string> {
  const user = await deps.findRank(discordId);
  if (!user) return `Não encontrei seu cadastro. Entre em ${deps.siteUrl} com Discord e Roblox.`;

  const level = user.rank_level;
  await syncMemberRoles(deps.discord, deps.guildId, discordId, roles, deps.rankRoles, level);
  if (level === 0) {
    return `Você ainda não tem patente (Civil). Peça sua entrada em ${deps.siteUrl}.`;
  }
  const rank = rankInfo(level);
  return `Pronto! Seu cargo agora é **${rank.tag} ${rank.name}**.`;
}
