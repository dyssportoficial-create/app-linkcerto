import type { Request, Response } from 'express';
import { getVercelApiApp } from '../server/vercelApp';

const app = getVercelApiApp();

export default function handler(req: Request, res: Response) {
  const rawUrl = req.url || '/';
  const qIndex = rawUrl.indexOf('?');
  const pathname = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
  const searchParams = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');

  const rewrittenParam = searchParams.get('__vercel_path');
  const queryObj = req.query as Record<string, unknown> | undefined;
  const queryFallback =
    queryObj && '__vercel_path' in queryObj
      ? Array.isArray(queryObj.__vercel_path)
        ? queryObj.__vercel_path.join('/')
        : typeof queryObj.__vercel_path === 'string'
          ? queryObj.__vercel_path
          : null
      : null;

  const targetPath = rewrittenParam ?? queryFallback;
  if (targetPath !== null) {
    searchParams.delete('__vercel_path');
    if (queryObj && '__vercel_path' in queryObj) {
      delete queryObj.__vercel_path;
    }
    const cleanPath = targetPath.replace(/^\/+/, '');
    const qs = searchParams.toString();
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
  } else if (!pathname.startsWith('/api/')) {
    const qs = searchParams.toString();
    const cleanPath = pathname.replace(/^\/+/, '');
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
  }

  return app(req, res);
}
