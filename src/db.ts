import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Config } from './config';
import { fromDbError } from './errors';

export interface User {
  id: string;
  discord_id: string;
  discord_username: string;
  discord_avatar: string | null;
  roblox_user_id: number | null;
  roblox_username: string | null;
  rank_level: number;
  enlisted_at: string | null;
  created_at: string;
  updated_at: string;
}

const PAGE = 50;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

function unwrap<T>({ data, error }: { data: unknown; error: { message: string; code?: string } | null }): T {
  if (error) throw fromDbError(error);
  return data as T;
}

/** Todo acesso ao Supabase passa por aqui. A service role key fica só neste processo. */
export function createDb(config: Config) {
  const sb: SupabaseClient = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async upsertDiscordUser(d: { id: string; username: string; avatar: string | null }) {
      return unwrap<User>(
        await sb
          .from('users')
          .upsert({ discord_id: d.id, discord_username: d.username, discord_avatar: d.avatar }, { onConflict: 'discord_id' })
          .select()
          .single(),
      );
    },
    async userById(id: string) {
      return unwrap<User | null>(await sb.from('users').select().eq('id', id).maybeSingle());
    },
    async userByDiscordId(discordId: string) {
      return unwrap<User | null>(await sb.from('users').select().eq('discord_id', discordId).maybeSingle());
    },
    async usersByRobloxIds(ids: number[]) {
      return unwrap<Pick<User, 'roblox_user_id' | 'rank_level' | 'updated_at'>[]>(
        await sb.from('users').select('roblox_user_id, rank_level, updated_at').in('roblox_user_id', ids),
      );
    },
    async searchUsers(q: string) {
      const pattern = `%${escapeLike(q)}%`;
      // Duas consultas separadas: o texto do usuário nunca é montado dentro de um filtro .or().
      const results = await Promise.all(
        ['roblox_username', 'discord_username'].map(async (column) =>
          unwrap<User[]>(await sb.from('users').select().ilike(column, pattern).limit(10)),
        ),
      );
      return [...new Map(results.flat().map((u) => [u.id, u])).values()];
    },
    async linkRoblox(userId: string, robloxId: number, username: string) {
      return unwrap<User>(
        await sb.rpc('link_roblox', { p_user_id: userId, p_roblox_user_id: robloxId, p_roblox_username: username }),
      );
    },
    async createEnlistment(userId: string) {
      return unwrap(await sb.rpc('create_enlistment', { p_user_id: userId }));
    },
    async latestRequest(userId: string) {
      return unwrap(
        await sb
          .from('enlistment_requests')
          .select('id, status, rejection_reason, attendant_username, created_at, claimed_at, resolved_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      );
    },
    async openRequests() {
      return unwrap(
        await sb
          .from('enlistment_requests')
          .select('*, user:users(discord_id, discord_username, roblox_user_id, roblox_username, rank_level)')
          .in('status', ['PENDING', 'IN_PROGRESS'])
          .order('created_at')
          .limit(100),
      );
    },
    async claimRequest(id: string, actorId: string, actorName: string) {
      return unwrap(await sb.rpc('claim_request', { p_request_id: id, p_actor_id: actorId, p_actor_name: actorName }));
    },
    async releaseRequest(id: string, actorId: string, isOwner: boolean) {
      return unwrap(await sb.rpc('release_request', { p_request_id: id, p_actor_id: actorId, p_is_owner: isOwner }));
    },
    async resolveRequest(a: { id: string; actorId: string; actorName: string; isOwner: boolean; approve: boolean; note: string }) {
      return unwrap<{ user_id: string }>(
        await sb.rpc('resolve_request', {
          p_request_id: a.id,
          p_actor_id: a.actorId,
          p_actor_name: a.actorName,
          p_is_owner: a.isOwner,
          p_approve: a.approve,
          p_note: a.note,
        }),
      );
    },
    async changeRank(a: { userId: string; actorId: string; actorName: string; isOwner: boolean; level: number; reason: string }) {
      return unwrap<User>(
        await sb.rpc('change_rank', {
          p_target_user_id: a.userId,
          p_actor_id: a.actorId,
          p_actor_name: a.actorName,
          p_is_owner: a.isOwner,
          p_new_level: a.level,
          p_reason: a.reason,
          p_attendant_max: config.ATTENDANT_MAX_RANK,
        }),
      );
    },
    async promotions(userId: string) {
      const rows = unwrap<{ old_rank_level: number; new_rank_level: number; created_at: string }[]>(
        await sb
          .from('rank_audit_logs')
          .select('old_rank_level, new_rank_level, created_at')
          .eq('target_user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100),
      );
      return rows.filter((r) => r.new_rank_level > r.old_rank_level);
    },
    async auditLog(page: number) {
      return unwrap(
        await sb
          .from('rank_audit_logs')
          .select('*, target:users(discord_username, roblox_username)')
          .order('created_at', { ascending: false })
          .range((page - 1) * PAGE, page * PAGE - 1),
      );
    },
    async attendantStats() {
      return unwrap(await sb.rpc('attendant_stats'));
    },
  };
}

export type Db = ReturnType<typeof createDb>;
