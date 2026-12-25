import { createReadStream } from 'node:fs';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { PhotoDto, TemplatePreviewDto } from '@photo-book/shared';
import { photos } from '../db/schema';
import { HttpError, parseBody } from '../errors';
import { autoLayout } from '../services/layout';
import { computePhotoStats, recommend } from '../services/recommend';
import { toPhotoDto } from './photos';

const recommendBody = z.object({
  occasion: z.string().max(40).optional(),
  mood: z.string().max(40).optional(),
  photoIds: z.array(z.string()).max(1000).optional(),
});

const previewBody = z.object({
  source: z.enum(['sample', 'mine']).default('sample'),
  seed: z.number().int().min(0).max(1_000_000).default(0),
  photoIds: z.array(z.string()).max(1000).optional(),
});

/** Previews with the user's photos use at most this many, to stay fast. */
const MAX_PREVIEW_PHOTOS = 120;

export const templateRoutes: FastifyPluginAsync = async (app) => {
  const { db, catalog, samples } = app;

  app.get('/templates', async () => catalog.templates);
  app.get('/layouts', async () => catalog.layouts);

  app.get('/samples', async () => samples.photos);

  app.get<{ Params: { file: string } }>('/samples/:file', async (req, reply) => {
    const file = samples.filePath(req.params.file);
    if (!file) throw new HttpError(404, 'Sample not found.');
    reply.header('Cache-Control', 'public, max-age=86400').type('image/jpeg');
    return reply.send(createReadStream(file));
  });

  /**
   * A full album for a template, built by the real auto-layout engine, with
   * either bundled sample photos or the user's own photos. Nothing is saved.
   */
  app.post<{ Params: { id: string } }>('/templates/:id/preview', async (req) => {
    const template = catalog.templateById.get(req.params.id);
    if (!template) throw new HttpError(404, 'Template not found.');
    const body = parseBody(previewBody, req.body);

    let source = body.source;
    let picked: PhotoDto[] = [];
    if (source === 'mine') {
      const owned = eq(photos.ownerId, req.ownerId);
      picked = db
        .select()
        .from(photos)
        .where(body.photoIds?.length ? and(owned, inArray(photos.id, body.photoIds)) : owned)
        .orderBy(desc(photos.createdAt))
        .limit(MAX_PREVIEW_PHOTOS)
        .all()
        .map(toPhotoDto);
      if (picked.length === 0) source = 'sample';
    }
    if (source === 'sample') {
      // Enough photos for a representative album, within the template's range.
      const count = Math.max(12, Math.min(24, template.minPhotos, samples.photos.length));
      picked = samples.pick(template.id, body.seed, count);
    }

    const pages = autoLayout(template, catalog.layoutById, picked, template.name);
    const result: TemplatePreviewDto = {
      source,
      pages: pages.map((p, position) => ({ id: `preview-${position}`, position, ...p })),
      photos: picked,
    };
    return result;
  });

  app.post('/recommendations', async (req) => {
    const body = parseBody(recommendBody, req.body);
    const owned = eq(photos.ownerId, req.ownerId);
    const rows = db
      .select({ orientation: photos.orientation, dominantColor: photos.dominantColor, takenAt: photos.takenAt })
      .from(photos)
      .where(body.photoIds?.length ? and(owned, inArray(photos.id, body.photoIds)) : owned)
      .all();
    return recommend(catalog.templates, body, computePhotoStats(rows));
  });
};
