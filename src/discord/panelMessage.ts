import { SYNC_BUTTON_ID } from './interactions';
import type { Discord } from './rest';

interface Message {
  id: string;
  author: { id: string };
  components?: { components?: { custom_id?: string }[] }[];
}

/** Publica a mensagem com o botão, ou atualiza a que o bot já publicou. */
export async function ensurePanelMessage(discord: Discord, channelId: string, botId: string) {
  const recent = await discord<Message[]>(`/channels/${channelId}/messages?limit=50`);
  const mine = recent.find(
    (m) => m.author.id === botId && m.components?.some((row) => row.components?.some((c) => c.custom_id === SYNC_BUTTON_ID)),
  );
  const body = {
    content:
      '## Cargo de patente\nSua patente foi aprovada ou alterada no site? Clique no botão abaixo para receber o cargo correspondente.',
    components: [
      { type: 1, components: [{ type: 2, style: 3, label: 'Atualizar / Sincronizar Cargo', custom_id: SYNC_BUTTON_ID }] },
    ],
    allowed_mentions: { parse: [] },
  };
  if (mine) {
    await discord(`/channels/${channelId}/messages/${mine.id}`, { method: 'PATCH', body });
    return 'updated' as const;
  }
  await discord(`/channels/${channelId}/messages`, { method: 'POST', body });
  return 'created' as const;
}
