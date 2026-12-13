export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Códigos levantados pelas funções do banco ('APP:CODIGO'). */
const DB_ERRORS: Record<string, [number, string]> = {
  USER_NOT_FOUND: [404, 'Usuário não encontrado.'],
  REQUEST_NOT_FOUND: [404, 'Requisição não encontrada.'],
  ROBLOX_MISMATCH: [409, 'Este Discord já está vinculado a outra conta Roblox.'],
  ROBLOX_IN_USE: [409, 'Esta conta Roblox já está vinculada a outro Discord.'],
  ROBLOX_REQUIRED: [409, 'Conecte sua conta Roblox primeiro.'],
  NOT_CIVIL: [409, 'O usuário não é mais Civil.'],
  ALREADY_OPEN: [409, 'Já existe uma solicitação aberta.'],
  NOT_PENDING: [409, 'Essa requisição já foi assumida ou concluída.'],
  NOT_IN_PROGRESS: [409, 'Assuma o atendimento antes de concluir.'],
  NOT_YOURS: [403, 'Essa requisição está com outro atendente.'],
  SELF_CHANGE: [403, 'Você não pode alterar ou atender a si mesmo.'],
  ABOVE_LIMIT: [403, 'Essa patente está acima do limite do Atendente.'],
  REASON_REQUIRED: [400, 'Informe o motivo da recusa.'],
  SAME_RANK: [409, 'O usuário já está nessa patente.'],
  INVALID_RANK: [400, 'Patente inválida.'],
};

export function fromDbError(error: { message?: string; code?: string }): Error {
  const code = /APP:([A-Z_]+)/.exec(error.message ?? '')?.[1];
  const known = code ? DB_ERRORS[code] : undefined;
  if (code && known) return new AppError(known[0], code, known[1]);
  return new Error(`Erro no banco (${error.code ?? '?'}): ${error.message ?? 'desconhecido'}`);
}
