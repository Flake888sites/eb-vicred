import type { NextFunction, Request, Response } from 'express';
import type { Config } from '../config';
import { AppError } from '../errors';
import type { Members, StaffRole } from '../discord/members';
import type { Cookies, Session } from './session';

export interface Locals {
  session: Session & { rid: number };
  role: StaffRole;
  username: string;
}

export function guards(config: Config, cookies: Cookies, members: Members, usernameOf: (uid: string) => Promise<string>) {
  /** Exige os DOIS logins (Discord e Roblox) nesta sessão. */
  function requireUser(req: Request, res: Response, next: NextFunction) {
    const session = cookies.getSession(req);
    if (!session) throw new AppError(401, 'LOGIN_REQUIRED', 'Entre com o Discord.');
    if (!session.rid) throw new AppError(403, 'ROBLOX_REQUIRED', 'Conecte sua conta Roblox.');
    res.locals.session = session;
    next();
  }

  /** Confere o cargo direto no Discord (cache de 30 s). Se o Discord falhar, nega. */
  async function requireStaff(_req: Request, res: Response, next: NextFunction) {
    const { did, uid } = res.locals.session as Session;
    let role: StaffRole;
    try {
      role = members.roleOf(await members.getMember(did));
    } catch {
      throw new AppError(503, 'DISCORD_UNAVAILABLE', 'Não consegui confirmar seu cargo no Discord. Tente de novo.');
    }
    if (role === 'USER') throw new AppError(403, 'FORBIDDEN', 'Área restrita a Atendentes e Dono.');
    res.locals.role = role;
    res.locals.username = await usernameOf(uid);
    next();
  }

  function requireOwner(_req: Request, res: Response, next: NextFunction) {
    if (res.locals.role !== 'OWNER') throw new AppError(403, 'FORBIDDEN', 'Somente o Dono.');
    next();
  }

  /** CSRF: além do SameSite=Lax, toda escrita precisa vir do próprio site e com JSON. */
  function csrf(req: Request, _res: Response, next: NextFunction) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('origin') !== config.BASE_URL || !req.is('application/json')) {
      throw new AppError(403, 'CSRF', 'Origem da requisição recusada.');
    }
    next();
  }

  return { requireUser, requireStaff, requireOwner, csrf };
}

export type Guards = ReturnType<typeof guards>;
