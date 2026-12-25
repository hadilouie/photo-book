import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { AlbumDto, AlbumPageDto, SlotContent } from '@photo-book/shared';
import type { DB } from '../db';
import { albumPages, albums, type AlbumRow, type AlbumPageRow } from '../db/schema';

export function toAlbumDto(album: AlbumRow, pages: AlbumPageRow[]): AlbumDto {
  return {
    id: album.id,
    title: album.title,
    templateId: album.templateId,
    status: album.status,
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
    pages: pages
      .sort((a, b) => a.position - b.position)
      .map<AlbumPageDto>((p) => ({
        id: p.id,
        position: p.position,
        layoutId: p.layoutId,
        slots: JSON.parse(p.slotsJson),
      })),
  };
}

export function findAlbum(db: DB, ownerId: string, albumId: string): AlbumRow | undefined {
  return db
    .select()
    .from(albums)
    .where(and(eq(albums.id, albumId), eq(albums.ownerId, ownerId)))
    .get();
}

export function loadPages(db: DB, albumId: string): AlbumPageRow[] {
  return db.select().from(albumPages).where(eq(albumPages.albumId, albumId)).orderBy(asc(albumPages.position)).all();
}

/** Replaces all pages of an album (inside the caller's transaction or on its own). */
export function replacePages(
  db: Pick<DB, 'delete' | 'insert'>,
  albumId: string,
  pages: { layoutId: string; slots: Record<string, SlotContent> }[],
): void {
  db.delete(albumPages).where(eq(albumPages.albumId, albumId)).run();
  if (pages.length === 0) return;
  db.insert(albumPages)
    .values(
      pages.map((p, position) => ({
        id: randomUUID(),
        albumId,
        position,
        layoutId: p.layoutId,
        slotsJson: JSON.stringify(p.slots),
      })),
    )
    .run();
}

/** Removes a deleted photo from every slot in the owner's albums. */
export function removePhotoFromAlbums(db: DB, ownerId: string, photoId: string): void {
  const albumIds = db
    .select({ id: albums.id })
    .from(albums)
    .where(eq(albums.ownerId, ownerId))
    .all()
    .map((a) => a.id);
  if (albumIds.length === 0) return;
  const pages = db.select().from(albumPages).where(inArray(albumPages.albumId, albumIds)).all();
  for (const page of pages) {
    const slots: Record<string, SlotContent> = JSON.parse(page.slotsJson);
    let changed = false;
    for (const content of Object.values(slots)) {
      if (content.photoId === photoId) {
        content.photoId = null;
        delete content.crop;
        delete content.fit;
        changed = true;
      }
    }
    if (changed) {
      db.update(albumPages).set({ slotsJson: JSON.stringify(slots) }).where(eq(albumPages.id, page.id)).run();
    }
  }
}
