import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import type { Config } from './config';
import type { Db } from './db';
import type { Members } from './discord/members';
import type { Discord } from './discord/rest';
import { AppError } from './errors';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { interactionRoutes } from './routes/interactions';
import { meRoutes } from './routes/me';
import { robloxRoutes } from './routes/roblox';
import { guards as createGuards, type Guards } from './security/middleware';
import { createLimiters, type Limiters } from './security/rateLimits';
import { cookies as createCookies, type Cookies } from './security/session';

export interface Services {
  config: Config;
  db: Db;
  discord: Discord;
  members: Members;
}

export interface Deps extends Services {
  cookies: Cookies;
  limiters: Limiters;
  guards: Guards;
}

export function createApp(services: Services) {
  const { config, db, members } = services;
  const cookies = createCookies(config);
  const deps: Deps = {
    ...services,
    cookies,
    limiters: createLimiters(),
    guards: createGuards(config, cookies, members, async (uid) => (await db.userById(uid))?.discord_username ?? 'desconhecido'),
  };

  const publicDir = join(__dirname, '..', 'public');
  const viewsDir = join(__dirname, '..', 'views');
  const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const legalPage = (file: string) => {
    const html = readFileSync(join(viewsDir, file), 'utf8')
      .replaceAll('{{CONTATO}}', escapeHtml(config.CONTACT_INFO || 'o servidor oficial do Discord'));
    return (_req: Request, res: Response) => { res.type('html').send(html); };
  };

  const app = express();
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'https://cdn.discordapp.com'],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
    }),
  );

  // Fora do limite global: health check do Render, jogo e Discord têm regras próprias.
  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
  app.use('/api/roblox', robloxRoutes(deps));
  app.use('/discord', interactionRoutes(deps));

  app.use(deps.limiters.global);
  app.use(cors({ origin: config.BASE_URL, credentials: true }));
  app.use(cookieParser(config.SESSION_SECRET));
  app.get('/privacidade', legalPage('privacidade.html'));
  app.get('/termos', legalPage('termos.html'));
  app.use(express.static(publicDir, { index: 'index.html' }));
  app.use('/auth', express.json({ limit: '2kb' }), authRoutes(deps));

  const api = express.Router();
  api.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  api.use(express.json({ limit: '4kb' }), deps.guards.csrf);
  api.use('/admin', adminRoutes(deps));
  api.use(meRoutes(deps));
  app.use('/api', api);

  app.use((_req, res) => { res.status(404).json({ error: 'NOT_FOUND', message: 'Não encontrado.' }); });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) {
      return void res.status(error.status).json({ error: error.code, message: error.message });
    }
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return void res.status(400).json({ error: 'INVALID_INPUT', message: `Dado inválido: ${issue?.path.join('.')} ${issue?.message}` });
    }
    // Erros do próprio Express (JSON malformado, corpo grande demais).
    const status = (error as { status?: number })?.status;
    if (status && status >= 400 && status < 500) {
      return void res.status(status).json({ error: 'BAD_REQUEST', message: 'Requisição inválida.' });
    }
    console.error('[erro]', error instanceof Error ? error.message : error);
    res.status(500).json({ error: 'INTERNAL', message: 'Erro interno.' });
  });

  return app;
}
