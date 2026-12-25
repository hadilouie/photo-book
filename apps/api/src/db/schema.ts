import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Until accounts exist (roadmap phase 4), `ownerId` is an anonymous session id
 * stored in a signed cookie. It will later be mapped to a user id.
 */
export const photos = sqliteTable(
  'photos',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    /** Paths are relative to the data directory. */
    originalPath: text('original_path').notNull(),
    webPath: text('web_path').notNull(),
    thumbPath: text('thumb_path').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    orientation: text('orientation', { enum: ['portrait', 'landscape', 'square'] }).notNull(),
    takenAt: text('taken_at'),
    dominantColor: text('dominant_color'),
    exifJson: text('exif_json'),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('photos_owner_idx').on(t.ownerId, t.createdAt)],
);

export const pageLayouts = sqliteTable('page_layouts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slotsJson: text('slots_json').notNull(),
});

export const templates = sqliteTable('templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** The full AlbumTemplate object (see @photo-book/shared). */
  dataJson: text('data_json').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const albums = sqliteTable(
  'albums',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    templateId: text('template_id')
      .notNull()
      .references(() => templates.id),
    title: text('title').notNull(),
    status: text('status', { enum: ['draft', 'published'] }).notNull().default('draft'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('albums_owner_idx').on(t.ownerId, t.updatedAt)],
);

export const albumPages = sqliteTable(
  'album_pages',
  {
    id: text('id').primaryKey(),
    albumId: text('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    layoutId: text('layout_id')
      .notNull()
      .references(() => pageLayouts.id),
    /** Record<slotId, SlotContent> */
    slotsJson: text('slots_json').notNull(),
  },
  (t) => [index('album_pages_album_idx').on(t.albumId, t.position)],
);

export type PhotoRow = typeof photos.$inferSelect;
export type AlbumRow = typeof albums.$inferSelect;
export type AlbumPageRow = typeof albumPages.$inferSelect;
