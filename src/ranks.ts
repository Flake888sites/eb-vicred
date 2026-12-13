/** Escada de patentes. O índice do array é o rank_level. */
export const RANKS = [
  { level: 0, name: 'Civil', tag: '[CIVIL]' },
  { level: 1, name: 'Cadete', tag: '[CAD]' },
  { level: 2, name: 'Recruta', tag: '[REC]' },
  { level: 3, name: 'Soldado', tag: '[SD]' },
  { level: 4, name: 'Cabo', tag: '[CB]' },
  { level: 5, name: '3º Sargento', tag: '[3º SGT]' },
  { level: 6, name: '2º Sargento', tag: '[2º SGT]' },
  { level: 7, name: '1º Sargento', tag: '[1º SGT]' },
  { level: 8, name: 'Subtenente', tag: '[ST]' },
  { level: 9, name: '2º Tenente', tag: '[2º TEN]' },
  { level: 10, name: '1º Tenente', tag: '[1º TEN]' },
  { level: 11, name: 'Capitão', tag: '[CAP]' },
  { level: 12, name: 'Major', tag: '[MAJ]' },
  { level: 13, name: 'Tenente-Coronel', tag: '[TC]' },
  { level: 14, name: 'Coronel', tag: '[CEL]' },
  { level: 15, name: 'General em treinamento', tag: '[GEN-T]' },
  { level: 16, name: 'General de Brigada', tag: '[GEN-BDA]' },
  { level: 17, name: 'General de Divisão', tag: '[GEN-DIV]' },
  { level: 18, name: 'General de Exército', tag: '[GEN-EX]' },
] as const;

export const MAX_RANK = RANKS.length - 1;

export function rankInfo(level: number): { level: number; name: string; tag: string } {
  return RANKS[level] ?? RANKS[0];
}

/** rank_level -> ID do cargo no Discord (Civil é opcional). */
export type RankRoleIds = ReadonlyMap<number, string>;

/** Calcula o que mudar nos cargos do membro. Cargos que não são de patente nunca são tocados. */
export function planRoleSync(current: readonly string[], rankRoles: RankRoleIds, level: number) {
  const target = rankRoles.get(level);
  const managed = new Set(rankRoles.values());
  return {
    add: target && !current.includes(target) ? [target] : [],
    remove: current.filter((id) => managed.has(id) && id !== target),
  };
}
