import { z } from 'zod';
import { MAX_RANK } from './ranks';

/** Remove caracteres de controle, invisíveis de direção e < >, e junta espaços. */
export function sanitizeText(value: string): string {
  return value
    .replace(/[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const reason = z.string().max(300).transform(sanitizeText).pipe(z.string().min(3, 'mínimo de 3 caracteres'));

export const uuidParam = z.object({ id: z.string().uuid() });
export const approveBody = z.object({ note: z.string().max(250).transform(sanitizeText).default('') }).strict();
export const rejectBody = z.object({ reason }).strict();
export const rankBody = z.object({ newRankLevel: z.number().int().min(0).max(MAX_RANK), reason }).strict();
export const emptyBody = z.object({}).strict();
export const searchQuery = z.object({
  q: z.string().trim().min(2).max(32).regex(/^[\p{L}\p{N}_. ]+$/u, 'use apenas letras, números, _ e .'),
});
export const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });

const robloxId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const robloxIdParam = z.object({
  robloxUserId: z.string().regex(/^[1-9]\d{0,15}$/).transform(Number).pipe(robloxId),
});
export const batchBody = z.object({ robloxUserIds: z.array(robloxId).min(1).max(50) }).strict();
