import type { Application } from 'express';

/** Colyseus'un Express uygulamasına HTTP uçlarını ekler. */
export function registerHttpRoutes(app: Application): void {
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
}
