import { z } from 'zod';
import { MAX_RANK, type RankRoleIds } from './ranks';

const snowflake = z.string().regex(/^\d{15,22}$/, 'deve ser um ID numérico do Discord');
const required = z.string().min(1, 'obrigatória');

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().default(3000),
  BASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32, 'use 32+ caracteres'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(3),
  CONTACT_INFO: z.string().default(''),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: required,
  DISCORD_CLIENT_ID: snowflake,
  DISCORD_CLIENT_SECRET: required,
  DISCORD_BOT_TOKEN: required,
  DISCORD_PUBLIC_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'copie a Public Key do app'),
  DISCORD_GUILD_ID: snowflake,
  DISCORD_INVITE_URL: z.string().default(''),
  DISCORD_ATTENDANT_ROLE_ID: snowflake,
  DISCORD_OWNER_ROLE_ID: snowflake,
  DISCORD_RANK_CHANNEL_ID: snowflake,
  ROBLOX_CLIENT_ID: required,
  ROBLOX_CLIENT_SECRET: required,
  ROBLOX_API_KEY: z.string().min(32, 'use 32+ caracteres'),
  ATTENDANT_MAX_RANK: z.coerce.number().int().min(0).max(MAX_RANK).default(MAX_RANK),
  SYNC_ON_DEMOTION: z.enum(['true', 'false']).default('false'),
});

export type Config = z.infer<typeof schema> & { isProd: boolean; rankRoles: RankRoleIds };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Variável vazia no painel conta como ausente.
  const clean = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const problems: string[] = [];

  const rankRoles = new Map<number, string>();
  for (let level = 0; level <= MAX_RANK; level++) {
    const key = `DISCORD_ROLE_RANK_${level}`;
    const value = clean[key]?.trim();
    if (!value) {
      if (level > 0) problems.push(`${key}: obrigatória`);
    } else if (!snowflake.safeParse(value).success) {
      problems.push(`${key}: deve ser um ID numérico do Discord`);
    } else {
      rankRoles.set(level, value);
    }
  }
  if (new Set(rankRoles.values()).size !== rankRoles.size) {
    problems.push('DISCORD_ROLE_RANK_*: há IDs repetidos');
  }

  const parsed = schema.safeParse(clean);
  if (!parsed.success) {
    problems.push(...parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  }
  if (problems.length || !parsed.success) {
    // Só nomes de variáveis e motivos; nunca os valores.
    throw new Error(`Configuração inválida:\n - ${problems.join('\n - ')}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === 'production';
  if (isProd && !data.BASE_URL.startsWith('https://')) throw new Error('BASE_URL precisa ser https em produção');
  return { ...data, BASE_URL: new URL(data.BASE_URL).origin, isProd, rankRoles };
}
