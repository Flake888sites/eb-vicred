import type { CookieOptions, Request, Response } from 'express';
import type { Config } from '../config';

/** Só identificadores. Cargos administrativos NUNCA ficam no cookie. */
export interface Session {
  uid: string; // users.id
  did: string; // discord_id
  rid?: number; // roblox_user_id confirmado por OAuth nesta sessão
  exp: number; // epoch ms
}

export interface OAuthState {
  provider: 'discord' | 'roblox';
  state: string;
  verifier?: string;
  exp: number;
}

const SESSION_MS = 12 * 60 * 60 * 1000;
const STATE_MS = 10 * 60 * 1000;

export function cookies(config: Config) {
  // O prefixo __Host- impede que um subdomínio grave ou sobrescreva o cookie.
  const prefix = config.isProd ? '__Host-' : '';
  const names = { session: `${prefix}eb_session`, state: `${prefix}eb_oauth` };
  const base: CookieOptions = { httpOnly: true, secure: config.isProd, sameSite: 'lax', signed: true, path: '/' };

  function read<T extends { exp: number }>(req: Request, name: string): T | null {
    const raw = req.signedCookies?.[name];
    if (typeof raw !== 'string') return null; // ausente ou assinatura inválida
    try {
      const value = JSON.parse(raw) as T;
      return value.exp > Date.now() ? value : null;
    } catch {
      return null;
    }
  }

  return {
    getSession: (req: Request) => read<Session>(req, names.session),
    setSession(res: Response, session: Omit<Session, 'exp'>) {
      const value: Session = { ...session, exp: Date.now() + SESSION_MS };
      res.cookie(names.session, JSON.stringify(value), { ...base, maxAge: SESSION_MS });
    },
    clearSession: (res: Response) => res.clearCookie(names.session, base),
    getState: (req: Request) => read<OAuthState>(req, names.state),
    setState(res: Response, state: Omit<OAuthState, 'exp'>) {
      res.cookie(names.state, JSON.stringify({ ...state, exp: Date.now() + STATE_MS }), { ...base, maxAge: STATE_MS });
    },
    clearState: (res: Response) => res.clearCookie(names.state, base),
  };
}

export type Cookies = ReturnType<typeof cookies>;
