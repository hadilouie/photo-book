import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, count, desc, eq } from 'drizzle-orm';
import type { PhotoDto } from '@photo-book/shared';
import { photos, type PhotoRow } from '../db/schema';
import { HttpError } from '../errors';
import { processImage, UnsupportedImageError } from '../services/images';
import { removePhotoFromAlbums } from '../services/albums';

export function toPhotoDto(row: PhotoRow): PhotoDto {
  return {
    id: row.id,
    originalName: row.originalName,
    width: row.width,
    height: row.height,
    orientation: row.orientation,
    takenAt: row.takenAt,
    dominantColor: row.dominantColor,
    createdAt: row.createdAt,
    thumbUrl: `/api/photos/${row.id}/thumb`,
    webUrl: `/api/photos/${row.id}/web`,
  };
}

export const photoRoutes: FastifyPluginAsync = async (app) => {
  const { db, settings } = app;

  const findOwned = (ownerId: string, id: string) =>
    db
      .select()
      .from(photos)
      .where(and(eq(photos.id, id), eq(photos.ownerId, ownerId)))
      .get();

  app.get('/photos', async (req) =>
    db.select().from(photos).where(eq(photos.ownerId, req.ownerId)).orderBy(desc(photos.createdAt)).all().map(toPhotoDto),
  );

  // One file per request, so the browser can show progress and retry each file.
  app.post('/photos', async (req, reply) => {
    const existing = db.select({ n: count() }).from(photos).where(eq(photos.ownerId, req.ownerId)).get()?.n ?? 0;
    if (existing >= settings.maxPhotosPerOwner) {
      throw new HttpError(409, `You have reached the limit of ${settings.maxPhotosPerOwner} photos.`);
    }

    const file = await req.file();
    if (!file) throw new HttpError(400, 'No file uploaded. Send it in the "file" field.');

    let input: Buffer;
    try {
      input = await file.toBuffer();
    } catch (err) {
      if ((err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new HttpError(413, `File is too large. The limit is ${settings.maxUploadBytes / 1024 / 1024} MB.`);
      }
      throw err;
    }

    let image;
    try {
      image = await processImage(input);
    } catch (err) {
      if (err instanceof UnsupportedImageError) throw new HttpError(415, err.message);
      throw err;
    }

    const id = randomUUID();
    const relDir = path.posix.join('photos', req.ownerId, id);
    const absDir = path.join(settings.dataDir, relDir);
    await fs.mkdir(absDir, { recursive: true });

    const row: PhotoRow = {
      id,
      ownerId: req.ownerId,
      originalName: (file.filename || 'photo').slice(0, 200),
      mimeType: image.mime,
      originalPath: path.posix.join(relDir, `original.${image.ext}`),
      webPath: path.posix.join(relDir, 'web.jpg'),
      thumbPath: path.posix.join(relDir, 'thumb.jpg'),
      width: image.width,
      height: image.height,
      orientation: image.orientation,
      takenAt: image.takenAt,
      dominantColor: image.dominantColor,
      exifJson: image.exif ? JSON.stringify(image.exif) : null,
      sizeBytes: input.length,
      createdAt: new Date().toISOString(),
    };

    try {
      await Promise.all([
        fs.writeFile(path.join(settings.dataDir, row.originalPath), input),
        fs.writeFile(path.join(settings.dataDir, row.webPath), image.web),
        fs.writeFile(path.join(settings.dataDir, row.thumbPath), image.thumb),
      ]);
      db.insert(photos).values(row).run();
    } catch (err) {
      await fs.rm(absDir, { recursive: true, force: true });
      throw err;
    }

    reply.code(201);
    return toPhotoDto(row);
  });

  app.get<{ Params: { id: string; variant: string } }>('/photos/:id/:variant', async (req, reply) => {
    const row = findOwned(req.ownerId, req.params.id);
    if (!row) throw new HttpError(404, 'Photo not found.');
    const variants: Record<string, [string, string]> = {
      thumb: [row.thumbPath, 'image/jpeg'],
      web: [row.webPath, 'image/jpeg'],
      original: [row.originalPath, row.mimeType],
    };
    const variant = variants[req.params.variant];
    if (!variant) throw new HttpError(404, 'Unknown photo size.');
    reply.header('Cache-Control', 'private, max-age=31536000, immutable').type(variant[1]);
    return reply.send(createReadStream(path.join(settings.dataDir, variant[0])));
  });

  app.delete<{ Params: { id: string } }>('/photos/:id', async (req, reply) => {
    const row = findOwned(req.ownerId, req.params.id);
    if (!row) throw new HttpError(404, 'Photo not found.');
    db.transaction((tx) => {
      tx.delete(photos).where(eq(photos.id, row.id)).run();
    });
    removePhotoFromAlbums(db, req.ownerId, row.id);
    await fs.rm(path.join(settings.dataDir, path.posix.dirname(row.originalPath)), { recursive: true, force: true });
    return reply.code(204).send();
  });
};
