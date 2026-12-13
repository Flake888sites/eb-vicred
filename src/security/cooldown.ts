/** Cooldown em memória por chave. Devolve 0 se liberado, ou os segundos que faltam. */
export function createCooldown(ms: number, now: () => number = Date.now) {
  const until = new Map<string, number>();
  return (key: string): number => {
    const t = now();
    const end = until.get(key) ?? 0;
    if (end > t) return Math.ceil((end - t) / 1000);
    if (until.size > 5000) for (const [k, v] of until) if (v <= t) until.delete(k);
    until.set(key, t + ms);
    return 0;
  };
}
