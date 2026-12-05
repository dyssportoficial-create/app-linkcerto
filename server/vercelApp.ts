import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createApiRouter } from './routes';

dotenv.config();

let cachedApp: express.Express | null = null;

export function getVercelApiApp(): express.Express {
  if (cachedApp) return cachedApp;

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter());
  app.use((_req, res) => {
    res.status(404).json({ error: 'Rota /api não encontrada.' });
  });

  cachedApp = app;
  return app;
}

export function createVercelRouteHandler(fixedApiPath: string) {
  const app = getVercelApiApp();
  return function vercelHandler(req: Request, res: Response) {
    const rawUrl = req.url || '';
    const qIndex = rawUrl.indexOf('?');
    const querySuffix = qIndex >= 0 ? rawUrl.slice(qIndex) : '';
    req.url = `${fixedApiPath}${querySuffix}`;
    return app(req, res);
  };
}
