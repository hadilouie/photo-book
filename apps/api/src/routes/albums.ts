import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { AlbumSummaryDto, SlotContent } from '@photo-book/shared';
import { albumPages, albums, photos } from '../db/schema';
import { HttpError, parseBody } from '../errors';
import { findAlbum, loadPages, replacePages, toAlbumDto } from '../services/albums';
import { autoLayout } from '../services/layout';

const title = z.string().trim().min(1).max(120);

const createBody = z.object({
  templateId: z.string(),
  title: title.optional(),
  photoIds: z.array(z.string()).max(1000).optional(),
});

const slotContent = z.object({
  photoId: z.string().nullable().optional(),
  text: z.string().max(500).optional(),
  crop: z
    .object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), zoom: z.number().min(1).max(4) })
    .optional(),
  fit: z.enum(['fit', 'fill']).optional(),
});

const updateBody = z.object({
  title: title.optional(),
  pages: z
    .array(z.object({ layoutId: z.string(), slots: z.record(z.string(), slotContent) }))
    .min(1)
    .max(300)
    .optional(),
});

export const albumRoutes: FastifyPluginAsync = async (app) => {
  const { db, catalog } = app;

  const ownedPhotos = (ownerId: string, ids?: string[]) => {
    const owned = eq(photos.ownerId, ownerId);
    return db
      .select()
      .from(photos)
      .where(ids ? and(owned, inArray(photos.id, ids)) : owned)
      .all();
  };

  const getOwned = (ownerId: string, id: string) => {
    const album = findAlbum(db, ownerId, id);
    if (!album) throw new HttpError(404, 'Album not found.');
    return album;
  };

  app.get('/albums', async (req) => {
    const rows = db.select().from(albums).where(eq(albums.ownerId, req.ownerId)).orderBy(desc(albums.updatedAt)).all();
    const ids = rows.map((r) => r.id);
    const pages = ids.length ? db.select().from(albumPages).where(inArray(albumPages.albumId, ids)).all() : [];
    return rows.map<AlbumSummaryDto>((album) => {
      const own = pages.filter((p) => p.albumId === album.id).sort((a, b) => a.position - b.position);
      const photoIdsOf = (slotsJson: string) =>
        Object.values(JSON.parse(slotsJson) as Record<string, SlotContent>)
          .map((s) => s.photoId)
          .filter((x): x is string => !!x);
      return {
        id: album.id,
        title: album.title,
        templateId: album.templateId,
        pageCount: own.length,
        photoCount: own.reduce((n, p) => n + photoIdsOf(p.slotsJson).length, 0),
        coverPhotoId: own[0] ? (photoIdsOf(own[0].slotsJson)[0] ?? null) : null,
        updatedAt: album.updatedAt,
      };
    });
  });

  app.post('/albums', async (req, reply) => {
    const body = parseBody(createBody, req.body);
    const template = catalog.templateById.get(body.templateId);
    if (!template) throw new HttpError(400, 'Unknown template.');
    const albumTitle = body.title ?? 'My photo album';
    const pages = autoLayout(template, catalog.layoutById, ownedPhotos(req.ownerId, body.photoIds), albumTitle);

    const now = new Date().toISOString();
    const id = randomUUID();
    db.transaction((tx) => {
      tx.insert(albums)
        .values({ id, ownerId: req.ownerId, templateId: template.id, title: albumTitle, createdAt: now, updatedAt: now })
        .run();
      replacePages(tx, id, pages);
    });
    reply.code(201);
    return toAlbumDto(getOwned(req.ownerId, id), loadPages(db, id));
  });

  app.get<{ Params: { id: string } }>('/albums/:id', async (req) => {
    const album = getOwned(req.ownerId, req.params.id);
    return toAlbumDto(album, loadPages(db, album.id));
  });

  app.put<{ Params: { id: string } }>('/albums/:id', async (req) => {
    const album = getOwned(req.ownerId, req.params.id);
    const body = parseBody(updateBody, req.body);

    let pages: { layoutId: string; slots: Record<string, SlotContent> }[] | undefined;
    if (body.pages) {
      const referenced = [...new Set(body.pages.flatMap((p) => Object.values(p.slots).map((s) => s.photoId)))].filter(
        (x): x is string => !!x,
      );
      const owned = new Set(referenced.length ? ownedPhotos(req.ownerId, referenced).map((p) => p.id) : []);
      pages = body.pages.map((page) => {
        const layout = catalog.layoutById.get(page.layoutId);
        if (!layout) throw new HttpError(400, `Unknown layout "${page.layoutId}".`);
        // Keep only slots that exist in the layout and photos that belong to this user.
        const slots: Record<string, SlotContent> = {};
        for (const slot of layout.slots) {
          const content = page.slots[slot.id];
          if (!content) continue;
          if (slot.kind === 'photo') {
            const photoId = content.photoId && owned.has(content.photoId) ? content.photoId : null;
            slots[slot.id] = {
              photoId,
              ...(photoId && content.crop ? { crop: content.crop } : {}),
              ...(photoId && content.fit ? { fit: content.fit } : {}),
            };
          } else {
            slots[slot.id] = { text: content.text ?? '' };
          }
        }
        return { layoutId: layout.id, slots };
      });
    }

    db.transaction((tx) => {
      tx.update(albums)
        .set({ title: body.title ?? album.title, updatedAt: new Date().toISOString() })
        .where(eq(albums.id, album.id))
        .run();
      if (pages) replacePages(tx, album.id, pages);
    });
    return toAlbumDto(getOwned(req.ownerId, album.id), loadPages(db, album.id));
  });

  /** Re-runs auto-layout with the photos currently in the album. Overwrites manual edits. */
  app.post<{ Params: { id: string } }>('/albums/:id/relayout', async (req) => {
    const album = getOwned(req.ownerId, req.params.id);
    const template = catalog.templateById.get(album.templateId);
    if (!template) throw new HttpError(409, 'This album uses a template that is no longer available.');
    const ids = [
      ...new Set(
        loadPages(db, album.id).flatMap((p) =>
          Object.values(JSON.parse(p.slotsJson) as Record<string, SlotContent>).map((s) => s.photoId),
        ),
      ),
    ].filter((x): x is string => !!x);
    const pages = autoLayout(template, catalog.layoutById, ids.length ? ownedPhotos(req.ownerId, ids) : [], album.title);
    db.transaction((tx) => {
      tx.update(albums).set({ updatedAt: new Date().toISOString() }).where(eq(albums.id, album.id)).run();
      replacePages(tx, album.id, pages);
    });
    return toAlbumDto(getOwned(req.ownerId, album.id), loadPages(db, album.id));
  });

  app.delete<{ Params: { id: string } }>('/albums/:id', async (req, reply) => {
    const album = getOwned(req.ownerId, req.params.id);
    db.delete(albums).where(eq(albums.id, album.id)).run();
    return reply.code(204).send();
  });
};
