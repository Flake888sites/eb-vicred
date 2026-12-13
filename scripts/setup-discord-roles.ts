/**
 * Cria no servidor os cargos de patente que faltam e imprime as linhas para o .env.
 * Uso: DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... npm run discord:roles
 */
import { discordClient } from '../src/discord/rest';
import { RANKS } from '../src/ranks';

async function main() {
  const { DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guild } = process.env;
  if (!token || !guild) throw new Error('Defina DISCORD_BOT_TOKEN e DISCORD_GUILD_ID.');
  const discord = discordClient(token);
  const existing = await discord<{ id: string; name: string }[]>(`/guilds/${guild}/roles`);
  const lines: string[] = [];

  // Cargo novo entra no fim da lista; criando do maior para o menor, o General fica em cima.
  for (const rank of [...RANKS].reverse()) {
    if (rank.level === 0) continue;
    const name = `${rank.tag} ${rank.name}`;
    let role = existing.find((r) => r.name === name || r.name === rank.name);
    if (!role) {
      role = await discord<{ id: string; name: string }>(`/guilds/${guild}/roles`, {
        method: 'POST',
        body: { name, permissions: '0', mentionable: false },
      });
      console.error(`criado: ${name}`);
      await new Promise((r) => setTimeout(r, 600));
    }
    lines.unshift(`DISCORD_ROLE_RANK_${rank.level}=${role.id}`);
  }
  console.log(lines.join('\n'));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
