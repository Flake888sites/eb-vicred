import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import { loadConfig } from '../src/config';
import { handleInteraction, SYNC_BUTTON_ID, type Interaction, type InteractionDeps } from '../src/discord/interactions';
import { memberDirectory } from '../src/discord/members';
import { ensurePanelMessage } from '../src/discord/panelMessage';
import { discordClient, DiscordError, type Discord } from '../src/discord/rest';
import { planRoleSync, RANKS } from '../src/ranks';
import { createCooldown } from '../src/security/cooldown';
import { pkceChallenge, safeEqual, verifyDiscordSignature } from '../src/security/crypto';
import { batchBody, rankBody, robloxIdParam, searchQuery } from '../src/validation';

const roles = new Map([[1, 'r1'], [2, 'r2'], [3, 'r3']]);

test('escada tem 19 níveis em ordem', () => {
  assert.equal(RANKS.length, 19);
  RANKS.forEach((r, i) => assert.equal(r.level, i));
});

test('sincronia: troca só cargos de patente', () => {
  assert.deepEqual(planRoleSync(['booster', 'r1', 'r2'], roles, 3), { add: ['r3'], remove: ['r1', 'r2'] });
  assert.deepEqual(planRoleSync(['r2'], roles, 2), { add: [], remove: [] });
  assert.deepEqual(planRoleSync(['vip', 'r3'], roles, 0), { add: [], remove: ['r3'] });
});

test('PKCE confere com o exemplo da RFC 7636', () => {
  assert.equal(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('comparação em tempo constante', () => {
  assert.ok(safeEqual('abc', 'abc'));
  assert.ok(!safeEqual('abc', 'abd'));
  assert.ok(!safeEqual('', 'abc'));
});

test('assinatura do Discord: aceita a válida e recusa adulteração e replay', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const hex = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  const body = Buffer.from('{"type":1}');
  const ts = '1000000';
  const sig = sign(null, Buffer.concat([Buffer.from(ts), body]), privateKey).toString('hex');
  assert.ok(verifyDiscordSignature(hex, sig, ts, body, 1000010));
  assert.ok(!verifyDiscordSignature(hex, sig, ts, Buffer.from('{"type":3}'), 1000010));
  assert.ok(!verifyDiscordSignature(hex, sig, ts, body, 1000000 + 301));
  assert.ok(!verifyDiscordSignature(hex, 'zz', ts, body, 1000010));
});

test('cooldown por usuário', () => {
  let t = 0;
  const cd = createCooldown(10_000, () => t);
  assert.equal(cd('a'), 0);
  assert.equal(cd('a'), 10);
  assert.equal(cd('b'), 0);
  t = 10_001;
  assert.equal(cd('a'), 0);
});

test('validação rejeita entradas ruins e limpa o motivo', () => {
  assert.equal(rankBody.parse({ newRankLevel: 3, reason: '  <b>ticket‮ 9</b> ' }).reason, 'b ticket 9 /b');
  assert.ok(!rankBody.safeParse({ newRankLevel: 19, reason: 'abc' }).success);
  assert.ok(!rankBody.safeParse({ newRankLevel: 1, reason: 'x'.repeat(301) }).success);
  assert.ok(!rankBody.safeParse({ newRankLevel: 1, reason: '   <>   ' }).success);
  assert.ok(!rankBody.safeParse({ newRankLevel: 1, reason: 'abc', extra: 1 }).success);
  assert.ok(!batchBody.safeParse({ robloxUserIds: Array(51).fill(1) }).success);
  assert.ok(!robloxIdParam.safeParse({ robloxUserId: '1e5' }).success);
  assert.equal(robloxIdParam.parse({ robloxUserId: '123' }).robloxUserId, 123);
  assert.ok(!searchQuery.safeParse({ q: 'a%' }).success);
  assert.ok(searchQuery.safeParse({ q: 'João_1' }).success);
});

test('configuração: lista o que falta sem vazar valores', () => {
  assert.throws(() => loadConfig({ SESSION_SECRET: 'segredo-curto' }), (e: Error) => {
    assert.match(e.message, /DISCORD_ROLE_RANK_18/);
    assert.match(e.message, /SESSION_SECRET/);
    assert.ok(!e.message.includes('segredo-curto'));
    return true;
  });
});

test('cargo administrativo é revalidado quando o cache expira; erro do Discord não vira permissão', async () => {
  let t = 0;
  let current: string[] = ['att'];
  let status = 0;
  const discord = (async () => {
    if (status) throw new DiscordError(status, 'x');
    return { roles: current };
  }) as Discord;
  const dir = memberDirectory(discord, { guild: 'g', owner: 'own', attendant: 'att' }, 30_000, () => t);
  assert.equal(dir.roleOf(await dir.getMember('u')), 'ATTENDANT');
  current = [];
  assert.equal(dir.roleOf(await dir.getMember('u')), 'ATTENDANT'); // ainda em cache
  t = 30_001;
  assert.equal(dir.roleOf(await dir.getMember('u')), 'USER');
  t = 70_000;
  status = 500;
  await assert.rejects(dir.getMember('u'));
  status = 404;
  assert.equal(await dir.getMember('u'), null);
});

test('cliente REST repete uma vez no 429', async () => {
  let calls = 0;
  const fakeFetch = (async () => {
    calls++;
    return calls === 1
      ? new Response('', { status: 429, headers: { 'retry-after': '0' } })
      : new Response('{"ok":true}', { status: 200 });
  }) as typeof fetch;
  assert.deepEqual(await discordClient('t', fakeFetch)('/x'), { ok: true });
  assert.equal(calls, 2);
});

function bot(rank: number | null, fail?: number) {
  const calls: { path: string; method: string; body?: any }[] = [];
  const deps: InteractionDeps = {
    discord: (async (path: string, o: any = {}) => {
      if (fail && o.method === 'PUT') throw new DiscordError(fail, 'x');
      calls.push({ path, method: o.method ?? 'GET', body: o.body });
    }) as Discord,
    guildId: 'g',
    rankRoles: roles,
    siteUrl: 'https://site',
    cooldown: createCooldown(10_000),
    findRank: async () => (rank === null ? null : { rank_level: rank, roblox_user_id: 1 }),
  };
  const click: Interaction = {
    type: 3, token: 'tk', application_id: 'app', guild_id: 'g',
    data: { custom_id: SYNC_BUTTON_ID }, member: { user: { id: 'u' }, roles: ['vip', 'r1'] },
  };
  return { calls, deps, click };
}

test('botão: aplica o cargo certo e responde em privado', async () => {
  const { calls, deps, click } = bot(3);
  const first = handleInteraction(click, deps);
  assert.deepEqual(first.response, { type: 5, data: { flags: 64 } });
  await first.followUp!();
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [
    'DELETE /guilds/g/members/u/roles/r1',
    'PUT /guilds/g/members/u/roles/r3',
    'PATCH /webhooks/app/tk/messages/@original',
  ]);
  assert.match(calls[2]!.body.content, /Soldado/);
  const again = handleInteraction(click, deps);
  assert.equal(again.followUp, undefined); // cooldown
});

test('botão: sem cadastro, Civil e bot sem permissão', async () => {
  for (const [rank, fail, expected, writes] of [
    [null, undefined, /Não encontrei seu cadastro/, 0],
    [0, undefined, /Civil/, 1],
    [3, 403, /cargo do bot precisa estar acima/, 1],
  ] as const) {
    const { calls, deps, click } = bot(rank, fail);
    await handleInteraction(click, deps).followUp!();
    assert.match(calls.at(-1)!.body.content, expected);
    assert.equal(calls.length - 1, writes);
  }
});

test('mensagem do botão: cria uma vez e depois atualiza a mesma', async () => {
  const messages: any[] = [];
  const discord = (async (_path: string, o: any = {}) => {
    if (!o.method) return messages;
    if (o.method === 'POST') messages.push({ id: '1', author: { id: 'bot' }, components: o.body.components });
  }) as Discord;
  assert.equal(await ensurePanelMessage(discord, 'c', 'bot'), 'created');
  assert.equal(await ensurePanelMessage(discord, 'c', 'bot'), 'updated');
  assert.equal(messages.length, 1);
});
