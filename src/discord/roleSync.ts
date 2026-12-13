import { planRoleSync, type RankRoleIds } from '../ranks';
import type { Discord } from './rest';

/** Deixa o membro somente com o cargo da patente `level` (entre os cargos de patente). */
export async function syncMemberRoles(
  discord: Discord,
  guildId: string,
  discordId: string,
  currentRoles: readonly string[],
  rankRoles: RankRoleIds,
  level: number,
) {
  const plan = planRoleSync(currentRoles, rankRoles, level);
  const path = (roleId: string) => `/guilds/${guildId}/members/${discordId}/roles/${roleId}`;
  const auditReason = `Sincronização de patente (nível ${level})`;
  // Um de cada vez: não sobrescreve outros cargos e respeita o rate limit do Discord.
  for (const id of plan.remove) await discord(path(id), { method: 'DELETE', auditReason });
  for (const id of plan.add) await discord(path(id), { method: 'PUT', auditReason });
  return plan;
}
