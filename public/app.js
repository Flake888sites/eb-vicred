'use strict';
const $ = (id) => document.getElementById(id);

/** Cria elementos sempre com textContent: nada vindo do servidor vira HTML. */
function el(tag, props = {}, ...filhos) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return node;
}

const ERROS = {
  FORA_DO_SERVIDOR: 'Entre no servidor do Discord antes de fazer login.',
  LOGIN_INVALIDO: 'O login expirou ou foi recusado. Tente de novo.',
  DISCORD_PRIMEIRO: 'Entre com o Discord primeiro.',
  FALHA_DISCORD: 'Não consegui falar com o Discord. Tente de novo.',
  FALHA_ROBLOX: 'Não consegui falar com o Roblox. Tente de novo.',
  ROBLOX_IN_USE: 'Esta conta Roblox já está vinculada a outro Discord.',
  ROBLOX_MISMATCH: 'Este Discord já está vinculado a outra conta Roblox.',
  MUITAS_TENTATIVAS: 'Muitas tentativas de login. Aguarde alguns minutos.',
};

let eu = null;
let aba = 'portal';
let relogios = [];

let avisoTimer;
function avisar(texto, erro = false) {
  const a = $('aviso');
  a.textContent = texto;
  a.className = erro ? 'aviso erro' : 'aviso';
  a.hidden = false;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { a.hidden = true; }, 6000);
}

async function api(caminho, corpo) {
  const opts = corpo === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo),
  };
  const res = await fetch(caminho, opts);
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.message || `Erro ${res.status}`);
  return dados;
}

/** Executa uma ação de botão, evitando clique duplo e mostrando o erro. */
async function agir(botao, acao, sucesso) {
  if (botao) botao.disabled = true;
  try {
    await acao();
    if (sucesso) avisar(sucesso);
  } catch (e) {
    avisar(e.message, true);
  } finally {
    if (botao) botao.disabled = false;
  }
}

const botao = (texto, onclick, classe = '') => el('button', { class: `botao ${classe}`.trim(), type: 'button', onclick }, texto);
const cartao = (...f) => el('section', { class: 'cartao' }, ...f);
const suave = (...f) => el('p', { class: 'suave' }, ...f);
const data = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const patente = (nivel) => eu.ranks[nivel] ?? eu.ranks[0];
const chip = (nivel) => el('span', { class: 'patente' }, `${patente(nivel).tag} ${patente(nivel).name}`);

function duracao(segundos) {
  if (segundos === null || segundos === undefined) return '—';
  const s = Math.max(0, Math.round(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}min` : m ? `${m}min ${s % 60}s` : `${s}s`;
}

function cronometro(rotulo, desde) {
  const node = el('span', { class: 'suave' });
  const atualizar = () => { node.textContent = `${rotulo}: ${duracao((Date.now() - new Date(desde)) / 1000)}`; };
  atualizar();
  relogios.push(atualizar);
  return node;
}
setInterval(() => relogios.forEach((f) => f()), 1000);

const tabela = (cabecalho, linhas) => el('div', { class: 'tabela' }, el('table', {},
  el('thead', {}, el('tr', {}, cabecalho.map((c) => el('th', {}, c)))),
  el('tbody', {}, linhas.map((l) => el('tr', {}, l.map((c, i) => el('td', { class: cabecalho[i] === 'Motivo' ? 'quebra' : '' }, c)))))));

// ---------- Login ----------
function telaLogin() {
  const discordOk = eu.step === 'roblox';
  const passo1 = cartao(
    el('h2', {}, '1) Entrar com Discord'),
    discordOk
      ? suave(`Conectado como ${eu.user.discordUsername} ✓`)
      : [suave('Você precisa estar no servidor oficial.'), el('a', { class: 'botao', href: '/auth/discord' }, 'Entrar com Discord')],
    eu.inviteUrl && !discordOk ? el('p', {}, el('a', { href: eu.inviteUrl, rel: 'noopener' }, 'Entrar no servidor')) : null,
  );
  const passo2 = cartao(
    el('h2', {}, '2) Conectar conta Roblox'),
    suave('Login oficial do Roblox. O site nunca vê sua senha.'),
    discordOk ? el('a', { class: 'botao', href: '/auth/roblox' }, 'Conectar Roblox') : suave('Disponível após o passo 1.'),
  );
  if (!discordOk) passo2.classList.add('apagado');
  return [passo1, passo2];
}

// ---------- Portal ----------
function telaPortal() {
  const u = eu.user;
  const pedido = eu.request;
  const aberto = pedido && (pedido.status === 'PENDING' || pedido.status === 'IN_PROGRESS');
  let situacao = null;
  if (pedido?.status === 'PENDING') situacao = suave(`Solicitação na fila desde ${data(pedido.created_at)}.`);
  if (pedido?.status === 'IN_PROGRESS') situacao = suave(`Em atendimento por ${pedido.attendant_username}.`);
  if (pedido?.status === 'REJECTED' && u.rankLevel === 0) situacao = suave(`Última solicitação recusada: ${pedido.rejection_reason}`);

  return [
    cartao(
      el('div', { class: 'linha' },
        u.avatar ? el('img', { class: 'avatar', src: u.avatar, alt: '' }) : null,
        el('div', {}, el('h2', {}, u.robloxUsername), suave(`Discord: ${u.discordUsername}`))),
      el('p', {}, chip(u.rankLevel)),
      suave(`Data de entrada: ${data(u.enlistedAt)}`),
    ),
    cartao(
      el('h2', {}, 'Cargo no Discord'),
      suave('Depois de uma aprovação ou mudança de patente, vá ao canal de cargos no Discord e clique em "Atualizar / Sincronizar Cargo".'),
    ),
    u.rankLevel === 0 ? cartao(
      el('h2', {}, 'Ingresso no Exército'),
      suave('Terminou o recrutamento no jogo? Envie sua solicitação para um Atendente.'),
      situacao,
      el('button', {
        class: 'botao', type: 'button', disabled: !!aberto,
        onclick: (ev) => agir(ev.target, async () => { await api('/api/enlistment', {}); await carregar(); }, 'Solicitação enviada.'),
      }, aberto ? 'Solicitação enviada' : 'Solicitar Entrada no Exército'),
    ) : null,
  ];
}

// ---------- Busca (pública e do painel) ----------
function busca(caminho, desenhar) {
  const campo = el('input', { placeholder: 'Nick do Roblox ou do Discord', minlength: 2, maxlength: 32, required: true });
  const saida = el('div', {});
  const form = el('form', {
    class: 'linha',
    onsubmit: (ev) => {
      ev.preventDefault();
      agir(ev.submitter, async () => {
        const lista = await api(`${caminho}?q=${encodeURIComponent(campo.value.trim())}`);
        saida.replaceChildren(...(lista.length ? lista.map(desenhar) : [suave('Ninguém encontrado.')]));
      });
    },
  }, campo, el('button', { class: 'botao', type: 'submit' }, 'Buscar'));
  return [form, saida];
}

const resumo = (m) => [
  el('h3', {}, `${m.robloxUsername ?? '(sem Roblox)'} · ${m.discordUsername}`),
  el('p', {}, chip(m.rankLevel)),
  suave(`Entrada: ${data(m.enlistedAt)}`),
];

function telaConsulta() {
  return cartao(el('h2', {}, 'Consulta de militar'), busca('/api/players/search', (m) => {
    const historico = el('div', {});
    return cartao(resumo(m), botao('Ver promoções', (ev) => agir(ev.target, async () => {
      const lista = await api(`/api/players/${m.id}/history`);
      historico.replaceChildren(lista.length
        ? tabela(['Quando', 'De', 'Para'], lista.map((h) => [data(h.created_at), patente(h.old_rank_level).name, patente(h.new_rank_level).name]))
        : suave('Sem promoções registradas.'));
    }), 'claro'), historico);
  }));
}

// ---------- Painel ----------
function itemFila(r, recarregar) {
  const meu = r.status === 'IN_PROGRESS';
  const texto = el('input', { placeholder: 'Comprovação ou motivo', maxlength: 250 });
  const enviar = (rota, corpo, msg) => (ev) =>
    agir(ev.target, async () => { await api(`/api/admin/requests/${r.id}/${rota}`, corpo()); await recarregar(); }, msg);
  return cartao(
    el('h3', {}, `${r.user.roblox_username} · ${r.user.discord_username}`),
    suave(`Roblox ID ${r.user.roblox_user_id} · aberto em ${data(r.created_at)}`),
    meu
      ? [suave(`Com ${r.attendant_username}`), cronometro('Atendimento', r.claimed_at), texto,
         el('div', { class: 'linha' },
           botao('Aprovar (Recruta)', enviar('approve', () => ({ note: texto.value }), 'Aprovado.')),
           botao('Recusar', enviar('reject', () => ({ reason: texto.value }), 'Recusado.'), 'perigo'),
           botao('Devolver à fila', enviar('release', () => ({}), 'Devolvido.'), 'claro'))]
      : [cronometro('Esperando', r.created_at), el('div', {}, botao('Assumir Atendimento', enviar('claim', () => ({}), 'Atendimento assumido.')))],
  );
}

function alterarPatente(m) {
  const limite = eu.role === 'OWNER' ? eu.ranks.length - 1 : eu.attendantMaxRank;
  const select = el('select', {}, eu.ranks.filter((p) => p.level <= limite).map((p) =>
    el('option', { value: p.level, selected: p.level === m.rankLevel }, `${p.level} - ${p.name}`)));
  const motivo = el('input', { placeholder: 'Motivo / ticket', minlength: 3, maxlength: 300, required: true });
  const cabecalho = el('div', {}, resumo(m));
  return cartao(cabecalho, el('form', {
    class: 'linha',
    onsubmit: (ev) => {
      ev.preventDefault();
      agir(ev.submitter, async () => {
        const novo = await api(`/api/admin/users/${m.id}/rank`, { newRankLevel: Number(select.value), reason: motivo.value });
        Object.assign(m, novo);
        cabecalho.replaceChildren(...resumo(m));
        motivo.value = '';
        avisar(novo.roleSynced ? 'Patente salva e cargo atualizado.' : 'Patente salva. O jogador deve clicar no botão do Discord.');
      });
    },
  }, select, motivo, el('button', { class: 'botao', type: 'submit' }, 'Salvar patente')));
}

function telaPainel() {
  const fila = el('div', {}, suave('Carregando…'));
  const stats = el('div', {});
  const logs = el('div', {});
  let pagina = 1;

  const carregarFila = async () => {
    const lista = await api('/api/admin/requests');
    relogios = [];
    fila.replaceChildren(...(lista.length ? lista.map((r) => itemFila(r, carregarFila)) : [suave('Fila vazia.')]));
  };
  const carregarStats = async () => {
    const lista = await api('/api/admin/stats');
    const total = lista.reduce((n, s) => n + Number(s.total), 0);
    const media = (campo) => (total ? lista.reduce((n, s) => n + s[campo] * Number(s.total), 0) / total : null);
    stats.replaceChildren(
      suave(`Geral: ${total} atendimentos · espera média ${duracao(media('avg_wait_seconds'))} · atendimento médio ${duracao(media('avg_handle_seconds'))}`),
      tabela(['Atendente', 'Total', 'Aprov.', 'Recus.', 'Espera média', 'Atendimento médio'], lista.map((s) =>
        [s.attendant_username, s.total, s.approved, s.rejected, duracao(s.avg_wait_seconds), duracao(s.avg_handle_seconds)])),
    );
  };
  const carregarLogs = async () => {
    const lista = await api(`/api/admin/audit?page=${pagina}`);
    logs.replaceChildren(
      tabela(['Quando', 'Militar', 'De', 'Para', 'Por', 'Motivo'], lista.map((l) => [
        data(l.created_at), l.target?.roblox_username ?? l.target?.discord_username ?? '?',
        patente(l.old_rank_level).name, patente(l.new_rank_level).name, l.actor_username, l.reason,
      ])),
      el('div', { class: 'linha' },
        el('button', { class: 'botao claro', type: 'button', disabled: pagina === 1, onclick: (ev) => { pagina -= 1; agir(ev.target, carregarLogs); } }, 'Anterior'),
        el('button', { class: 'botao claro', type: 'button', disabled: lista.length < 50, onclick: (ev) => { pagina += 1; agir(ev.target, carregarLogs); } }, 'Próxima')),
    );
  };
  agir(null, () => Promise.all([carregarFila(), carregarStats(), carregarLogs()]));

  return [
    cartao(el('div', { class: 'linha entre' }, el('h2', {}, 'Fila de requisições'),
      botao('Atualizar', (ev) => agir(ev.target, () => Promise.all([carregarFila(), carregarStats(), carregarLogs()])), 'claro')), fila),
    cartao(el('h2', {}, 'Alterar patente'), busca('/api/admin/users', alterarPatente)),
    cartao(el('h2', {}, 'Tempo de atendimento'), stats),
    cartao(el('h2', {}, 'Auditoria'), logs),
    eu.role === 'OWNER' ? cartao(el('h2', {}, 'Bot'), botao('Republicar mensagem do botão', (ev) =>
      agir(ev.target, () => api('/api/admin/panel-message', {}), 'Mensagem atualizada no canal.'))) : null,
  ];
}

// ---------- Navegação ----------
function desenhar() {
  relogios = [];
  const pronto = eu.step === 'ready';
  $('sair').hidden = eu.step === 'discord';
  $('abas').hidden = !pronto;
  let tela;
  if (!pronto) tela = telaLogin();
  else {
    const abas = [['portal', 'Meu portal'], ['consulta', 'Consulta']];
    if (eu.role !== 'USER') abas.push(['painel', 'Painel']);
    if (!abas.some(([id]) => id === aba)) aba = 'portal';
    $('abas').replaceChildren(...abas.map(([id, nome]) => el('button', {
      class: 'botao claro', type: 'button', 'aria-selected': String(id === aba), onclick: () => { aba = id; desenhar(); },
    }, nome)));
    tela = { portal: telaPortal, consulta: telaConsulta, painel: telaPainel }[aba]();
  }
  $('conteudo').replaceChildren(...[tela].flat().filter(Boolean));
}

async function carregar() {
  eu = await api('/api/me');
  desenhar();
}

$('sair').addEventListener('click', (ev) => agir(ev.target, async () => { await api('/auth/logout', {}); await carregar(); }));

const erro = new URLSearchParams(location.search).get('erro');
if (erro) {
  avisar(ERROS[erro] ?? 'Não foi possível concluir.', true);
  history.replaceState(null, '', '/');
}
carregar().catch((e) => {
  $('conteudo').replaceChildren(suave('Não foi possível carregar o site.'));
  avisar(e.message, true);
});
