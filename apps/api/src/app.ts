import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { config as defaultConfig, type AppConfig } from './config';
import { openDatabase, type DB } from './db';
import session from './plugins/session';
import { Catalog, seedCatalog } from './services/catalog';
import { SampleLibrary } from './services/samples';
import { photoRoutes } from './routes/photos';
import { templateRoutes } from './routes/templates';
import { albumRoutes } from './routes/albums';

declare module 'fastify' {
  interface FastifyInstance {
    db: DB;
    catalog: Catalog;
    samples: SampleLibrary;
    settings: AppConfig;
  }
}

export async function buildApp(overrides: Partial<AppConfig> & { logger?: boolean } = {}) {
  const { logger = true, ...rest } = overrides;
  const settings: AppConfig = { ...defaultConfig, ...rest };

  const app = Fastify({ logger, bodyLimit: 4 * 1024 * 1024 });

  const db = openDatabase(settings.dbFile);
  seedCatalog(db, settings.templatesDir);
  app.decorate('db', db);
  app.decorate('catalog', new Catalog(db));
  app.decorate('samples', new SampleLibrary(path.join(settings.templatesDir, 'samples')));
  app.decorate('settings', settings);
  app.addHook('onClose', async () => {
    db.$client.close();
  });

  await app.register(session, { secret: settings.sessionSecret, secure: settings.isProd });
  await app.register(multipart, { limits: { fileSize: settings.maxUploadBytes, files: 1 } });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(photoRoutes, { prefix: '/api' });
  await app.register(templateRoutes, { prefix: '/api' });
  await app.register(albumRoutes, { prefix: '/api' });

  // In production the API also serves the built Vue app (apps/web/dist).
  const hasWeb = fs.existsSync(path.join(settings.webDistDir, 'index.html'));
  if (hasWeb) await app.register(fastifyStatic, { root: settings.webDistDir });
  app.setNotFoundHandler((req, reply) => {
    if (hasWeb && req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
    return reply.code(404).send({ message: 'Not found.' });
  });

  return app;
}
