import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AlbumTemplate, PageLayout } from '@photo-book/shared';
import type { DB } from '../db';
import { pageLayouts, templates } from '../db/schema';

const slotSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['photo', 'text']),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  w: z.number().positive().max(100),
  h: z.number().positive().max(100),
  role: z.enum(['title', 'subtitle', 'caption']).optional(),
  fit: z.enum(['fit', 'fill']).optional(),
  band: z.boolean().optional(),
});

const layoutSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slots: z.array(slotSchema).min(1),
});

const templateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  description: z.string(),
  occasions: z.array(z.string()).min(1),
  moods: z.array(z.string()).min(1),
  tags: z.array(z.string()),
  palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1),
  preferredOrientation: z.enum(['portrait', 'landscape', 'square', 'any']),
  minPhotos: z.number().int().nonnegative(),
  maxPhotos: z.number().int().positive(),
  coverLayout: z.string(),
  innerLayouts: z.array(z.string()).min(1),
  style: z.object({
    pageBackground: z.string(),
    textColor: z.string(),
    accentColor: z.string(),
    headingFont: z.string(),
    bodyFont: z.string(),
    photoFrame: z.enum(['none', 'border', 'polaroid', 'line']),
    frameColor: z.string(),
    photoRadius: z.number().min(0),
    photoShadow: z.boolean(),
    decoration: z.enum(['none', 'confetti', 'paper', 'dots', 'stripes', 'grid', 'frame']),
    titleAlign: z.enum(['left', 'center']),
    photoFit: z.enum(['fit', 'fill']).optional(),
  }),
});

/** Loads layouts and templates from the JSON files in /templates and upserts them into the database. */
export function seedCatalog(db: DB, templatesDir: string): void {
  const layouts = z
    .array(layoutSchema)
    .parse(JSON.parse(fs.readFileSync(path.join(templatesDir, 'layouts.json'), 'utf8')));
  const layoutIds = new Set(layouts.map((l) => l.id));

  const albumsDir = path.join(templatesDir, 'albums');
  const files = fs.readdirSync(albumsDir).filter((f) => f.endsWith('.json'));
  const parsed: AlbumTemplate[] = files.map((file) => {
    const raw = JSON.parse(fs.readFileSync(path.join(albumsDir, file), 'utf8'));
    const result = templateSchema.safeParse(raw);
    if (!result.success) throw new Error(`Invalid template ${file}: ${result.error.message}`);
    const t = result.data;
    for (const id of [t.coverLayout, ...t.innerLayouts]) {
      if (!layoutIds.has(id)) throw new Error(`Template ${file} uses unknown layout "${id}"`);
    }
    return t;
  });

  const now = new Date().toISOString();
  db.transaction((tx) => {
    for (const l of layouts) {
      const slotsJson = JSON.stringify(l.slots);
      tx.insert(pageLayouts)
        .values({ id: l.id, name: l.name, slotsJson })
        .onConflictDoUpdate({ target: pageLayouts.id, set: { name: l.name, slotsJson } })
        .run();
    }
    for (const t of parsed) {
      const dataJson = JSON.stringify(t);
      tx.insert(templates)
        .values({ id: t.id, name: t.name, dataJson, createdAt: now, updatedAt: now })
        // isActive is intentionally not overwritten, so an admin can disable a template.
        .onConflictDoUpdate({ target: templates.id, set: { name: t.name, dataJson, updatedAt: now } })
        .run();
    }
  });
}

/** In-memory view of the active templates and all layouts. */
export class Catalog {
  templates: AlbumTemplate[] = [];
  layouts: PageLayout[] = [];
  templateById = new Map<string, AlbumTemplate>();
  layoutById = new Map<string, PageLayout>();

  constructor(private db: DB) {
    this.reload();
  }

  reload(): void {
    this.layouts = this.db
      .select()
      .from(pageLayouts)
      .all()
      .map((r) => ({ id: r.id, name: r.name, slots: JSON.parse(r.slotsJson) }));
    this.templates = this.db
      .select()
      .from(templates)
      .where(eq(templates.isActive, true))
      .all()
      .map((r) => JSON.parse(r.dataJson) as AlbumTemplate)
      .sort((a, b) => a.name.localeCompare(b.name));
    this.layoutById = new Map(this.layouts.map((l) => [l.id, l]));
    this.templateById = new Map(this.templates.map((t) => [t.id, t]));
  }
}
