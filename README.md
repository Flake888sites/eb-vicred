# EB do VicRed: site, atendimento, API de patentes e bot

Um único Web Service Node.js/TypeScript no Render, com banco no Supabase.

```
Navegador ──> Express (site + API) ──> Supabase (PostgreSQL)
Jogo Roblox ──X-API-KEY──> /api/roblox/*
Discord ──assinado──> /discord/interactions ──> REST do Discord (cargos)
```

O bot usa **Interactions por HTTP**, sem conexão permanente (gateway). Gasta menos memória, mas aparece **offline** na lista de membros. Os botões funcionam normalmente.

## Arquitetura de pastas

```
eb-vicred/
├─ supabase/schema.sql        tabelas, índices, constraints e funções atômicas
├─ src/
│  ├─ server.ts  app.ts       inicialização e montagem do Express
│  ├─ config.ts               valida as variáveis de ambiente
│  ├─ ranks.ts                escada de patentes e plano de sincronia de cargos
│  ├─ db.ts                   único ponto de acesso ao Supabase
│  ├─ validation.ts errors.ts
│  ├─ security/               sessão, CSRF, rate limits, PKCE, assinaturas
│  ├─ discord/                OAuth, REST, cargos, botão
│  ├─ roblox/oauth.ts
│  └─ routes/                 auth, me, admin, roblox, interactions
├─ public/                    frontend (HTML, CSS e JS sem framework)
├─ views/                     privacidade e termos
├─ roblox/PatentesServer.server.luau
├─ scripts/setup-discord-roles.ts
└─ test/
```

## Variáveis de ambiente (Render)

A lista completa e comentada está em [.env.example](.env.example). No Render: **Environment > Add from .env** e cole tudo de uma vez.

| Grupo | Variáveis |
|---|---|
| Aplicação | `NODE_ENV`, `BASE_URL`, `SESSION_SECRET`, `TRUST_PROXY_HOPS`, `CONTACT_INFO` |
| Supabase | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| Discord | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY`, `DISCORD_GUILD_ID`, `DISCORD_INVITE_URL`, `DISCORD_ATTENDANT_ROLE_ID`, `DISCORD_OWNER_ROLE_ID`, `DISCORD_RANK_CHANNEL_ID` |
| Patentes | `DISCORD_ROLE_RANK_0` (opcional) a `DISCORD_ROLE_RANK_18` |
| Roblox | `ROBLOX_CLIENT_ID`, `ROBLOX_CLIENT_SECRET`, `ROBLOX_API_KEY` |
| Regras | `ATTENDANT_MAX_RANK`, `SYNC_ON_DEMOTION` |

## Instalação passo a passo (dá para fazer pelo celular)

### 1. Supabase
1. Crie um projeto.
2. **SQL Editor** > cole todo o `supabase/schema.sql` > **Run**.
3. Em **Project Settings > API**, copie a URL e a chave `service_role` (ou uma *secret key* `sb_secret_...`).

### 2. Discord
1. Em <https://discord.com/developers/applications>, crie um aplicativo.
2. Copie **Application ID** e **Public Key** (General Information), **Client Secret** (OAuth2) e o **Token** (Bot).
3. Em **OAuth2 > Redirects**, adicione `https://SEU-SITE.onrender.com/auth/discord/callback`.
4. Convide o bot (troque `APP_ID`):
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot&permissions=268504064`
5. No Discord, ative **Configurações > Avançado > Modo desenvolvedor** para copiar os IDs do servidor, dos cargos Atendente e Dono e do canal do botão.
6. O cargo do bot precisa ficar **acima** de todos os cargos de patente.

### 3. Roblox
1. Em <https://create.roblox.com>, crie um app **OAuth 2.0** com os escopos `openid` e `profile`.
2. Redirect: `https://SEU-SITE.onrender.com/auth/roblox/callback`.
3. Guarde o Client ID e o Secret (o secret aparece uma vez só).

> **Atenção:** app novo fica em modo privado, com limite de **10 usuários**. Para abrir ao público, envie para revisão com os links `https://SEU-SITE.onrender.com/privacidade` e `/termos`, um vídeo de até 1 minuto mostrando o login desde deslogado e a justificativa dos escopos.
> Fonte: <https://create.roblox.com/docs/cloud/auth/oauth2-registration>

### 4. Código no GitHub (GitHub Codespaces no navegador)
1. Crie um repositório **privado**, abra um Codespace e envie o `eb-vicred.zip`.
2. No terminal:
```bash
unzip eb-vicred.zip && cp -r eb-vicred/. . && rm -rf eb-vicred eb-vicred.zip
npm install && npm test && npm run build
git add -A && git commit -m "primeira versão" && git push
```
3. Para criar os 18 cargos de patente e obter os IDs:
```bash
read -s DISCORD_BOT_TOKEN && export DISCORD_BOT_TOKEN   # cole o token e Enter
DISCORD_GUILD_ID=ID_DO_SERVIDOR npm run discord:roles
```
Copie as linhas `DISCORD_ROLE_RANK_n=...` para as variáveis.

### 5. Render
1. **New > Web Service** com o repositório.
2. Build: `npm install --include=dev && npm run build` · Start: `npm start` · Health check: `/api/health`.
3. Cole as variáveis (`openssl rand -hex 32` gera `SESSION_SECRET` e `ROBLOX_API_KEY`). Faça o deploy.

### 6. Ligar o botão
Depois do deploy, no portal do Discord: **General Information > Interactions Endpoint URL** = `https://SEU-SITE.onrender.com/discord/interactions` > Save. O Discord testa o endereço na hora. A mensagem com o botão é publicada quando o servidor inicia.

### 7. Jogo
Ative HTTP Requests, crie o secret `EB_API_KEY` e coloque `roblox/PatentesServer.server.luau` em **ServerScriptService**, ajustando `BASE_URL`. Os detalhes estão no topo do arquivo.

## Verificação depois do deploy
- [ ] `/api/health` responde `{"ok":true}`.
- [ ] Login Discord + Roblox chega ao portal.
- [ ] Logado como Dono, abra `/api/admin/diagnostico-ip`: o campo `ip` deve ser o seu IP público. Se não for, ajuste `TRUST_PROXY_HOPS` (o padrão 3 vem de relato da comunidade, não de documentação do Render).
- [ ] Com duas contas: pedir entrada, assumir, aprovar, clicar no botão e receber o cargo de Recruta.
- [ ] No jogo, o jogador aprovado tem o atributo `RankLevel = 2`.

## API do jogo
Cabeçalho `X-API-KEY`.
- `GET /api/roblox/player/:robloxUserId` → `{ linked, rankLevel, rankName, rankTag, updatedAt }`
- `POST /api/roblox/players/batch` com `{ "robloxUserIds": [1,2] }` (até 50) → `{ players: [...] }`

Jogador sem cadastro volta como Civil, com `linked: false` e `updatedAt: ""`.

## Segurança e regras
- Cargos administrativos são conferidos no Discord a cada ação (cache de 30 s). Se o Discord falhar, o acesso é negado.
- Cookies assinados `HttpOnly`/`Secure`/`Lax`, OAuth com `state` (e PKCE no Roblox), conferência de `Origin` em toda escrita.
- RLS ligado sem políticas: só o backend lê o banco. O log de auditoria não pode ser editado nem apagado pelo backend.
- Atendente não altera nem atende a si mesmo (o Dono pode alterar qualquer um).
- Só quem assumiu (ou o Dono) conclui um atendimento.
- A consulta pública mostra promoções; motivos e punições só aparecem no painel.
- Limites: 120 req/min por IP no site; 10 por 15 min em cada rota de login; 3 pedidos por hora; 20 ações por minuto por atendente; botão a cada 10 s; API do jogo 600 req/min por IP.

## Limitações a conhecer
- **Render gratuito** dorme após 15 minutos sem tráfego e leva cerca de 1 minuto para acordar; o primeiro clique no botão falha nesse caso. Um monitor de uptime chamando `/api/health` a cada 10 minutos evita isso (são 750 h gratuitas por mês). <https://render.com/docs/free>
- Há relatos de o Discord limitar (erro 429/1015) bots em IPs compartilhados como os do Render gratuito.
- O Supabase gratuito pausa projetos sem uso por alguns dias.
- Os contadores de rate limit ficam em memória: zeram ao reiniciar e valem para uma instância.
- Quem é rebaixado mantém o cargo antigo até clicar no botão, a menos que `SYNC_ON_DEMOTION=true`.

## Manutenção
Desvincular um Roblox ligado por engano (SQL Editor):
```sql
update public.users set roblox_user_id = null, roblox_username = null where discord_id = 'ID_DO_DISCORD';
```
