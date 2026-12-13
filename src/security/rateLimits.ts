import { rateLimit, type Options } from 'express-rate-limit';

function limiter(windowMs: number, limit: number, extra: Partial<Options> = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'RATE_LIMITED', message: 'Muitas requisições. Aguarde um pouco.' },
    ...extra,
  });
}

const MIN = 60_000;

export function createLimiters() {
  return {
    /** Site e API do painel, por IP. */
    global: limiter(MIN, 120),
    /** Início e retorno do OAuth: 10 por 15 min por IP, contados em separado por rota. */
    auth: () =>
      limiter(15 * MIN, 10, {
        handler: (_req, res) => res.redirect('/?erro=MUITAS_TENTATIVAS'),
      }),
    /** Pedido de entrada: 3 por hora por usuário (usar depois de requireUser). */
    enlist: limiter(60 * MIN, 3, { keyGenerator: (_req, res) => String(res.locals.session.did) }),
    /** Ações de atendente que alteram dados (usar depois de requireStaff). */
    staffWrite: limiter(MIN, 20, { keyGenerator: (_req, res) => String(res.locals.session.did) }),
    /** Servidores do jogo com chave válida. */
    robloxOk: limiter(MIN, 600),
    /** Chave errada: contado à parte para nunca bloquear o jogo legítimo. */
    robloxBad: limiter(15 * MIN, 20),
    /** Interações do Discord com assinatura inválida. */
    interactionsBad: limiter(15 * MIN, 20),
  };
}

export type Limiters = ReturnType<typeof createLimiters>;
