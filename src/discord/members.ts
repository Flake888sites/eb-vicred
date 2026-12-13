import { DiscordError, type Discord } from './rest';

export type StaffRole = 'OWNER' | 'ATTENDANT' | 'USER';

export interface Member {
  roles: string[];
}

/** Consulta de membros com cache curto (revalida cargos administrativos no servidor). */
export function memberDirectory(
  discord: Discord,
  ids: { guild: string; owner: string; attendant: string },
  ttlMs = 30_000,
  now: () => number = Date.now,
) {
  const cache = new Map<string, { at: number; member: Member | null }>();

  async function getMember(discordId: string): Promise<Member | null> {
    const hit = cache.get(discordId);
    if (hit && now() - hit.at < ttlMs) return hit.member;
    let member: Member | null;
    try {
      member = await discord<Member>(`/guilds/${ids.guild}/members/${discordId}`);
    } catch (e) {
      if (e instanceof DiscordError && e.status === 404) member = null;
      else throw e; // falha do Discord: quem chama nega o acesso
    }
    if (cache.size > 2000) cache.clear();
    cache.set(discordId, { at: now(), member });
    return member;
  }

  function roleOf(member: Member | null): StaffRole {
    if (member?.roles.includes(ids.owner)) return 'OWNER';
    if (member?.roles.includes(ids.attendant)) return 'ATTENDANT';
    return 'USER';
  }

  return { getMember, roleOf, forget: (discordId: string) => cache.delete(discordId) };
}

export type Members = ReturnType<typeof memberDirectory>;
