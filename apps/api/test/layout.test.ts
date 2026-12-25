import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { photoSlots, type AlbumTemplate, type PageLayout } from '@photo-book/shared';
import { assignPage, autoLayout, dateRangeLabel, photoSlotMatch, type LayoutPhoto } from '../src/services/layout';

const templatesDir = path.resolve(import.meta.dirname, '../../../templates');
const layouts: PageLayout[] = JSON.parse(fs.readFileSync(path.join(templatesDir, 'layouts.json'), 'utf8'));
const layoutById = new Map(layouts.map((l) => [l.id, l]));
const loadTemplate = (id: string): AlbumTemplate =>
  JSON.parse(fs.readFileSync(path.join(templatesDir, 'albums', `${id}.json`), 'utf8'));
const allTemplates = fs.readdirSync(path.join(templatesDir, 'albums')).map((f) => loadTemplate(f.replace('.json', '')));

/** Typical camera shapes: 3:2 and 4:3 landscape, their portrait versions, and square. */
const SHAPES: Record<string, [number, number]> = {
  land32: [6000, 4000],
  land43: [4000, 3000],
  land169: [3840, 2160],
  port23: [4000, 6000],
  port34: [3000, 4000],
  square: [3000, 3000],
};

function makePhotos(n: number, shape: (i: number) => keyof typeof SHAPES): LayoutPhoto[] {
  return Array.from({ length: n }, (_, i): LayoutPhoto => {
    const [width, height] = SHAPES[shape(i)];
    return {
      id: `p${i}`,
      width,
      height,
      takenAt: new Date(Date.UTC(2024, 5, 1, 10, i)).toISOString(),
      createdAt: new Date().toISOString(),
    };
  });
}

const mixed = (i: number) => (['land32', 'port23', 'land43', 'land32', 'port34', 'land169', 'square'] as const)[i % 7];

const placedIds = (pages: ReturnType<typeof autoLayout>) =>
  pages.flatMap((p) => Object.values(p.slots).map((s) => s.photoId)).filter(Boolean);

/** Shape match of every placed photo with its slot. */
function matches(pages: ReturnType<typeof autoLayout>, photos: LayoutPhoto[]) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  return pages.flatMap((page) =>
    photoSlots(layoutById.get(page.layoutId)!)
      .filter((s) => page.slots[s.id]?.photoId)
      .map((s) => photoSlotMatch(byId.get(page.slots[s.id].photoId!)!, s)),
  );
}

describe('autoLayout', () => {
  it.each(allTemplates.map((t) => [t.id, t] as const))('%s places every photo exactly once', (_, template) => {
    for (const n of [0, 1, 7, 23, 60]) {
      const photos = makePhotos(n, mixed);
      const pages = autoLayout(template, layoutById, photos, 'Test');
      const ids = placedIds(pages);
      expect(ids).toHaveLength(n);
      expect(new Set(ids).size).toBe(n);
      expect(pages[0].layoutId).toBe(template.coverLayout);
      expect(pages.length).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(allTemplates.map((t) => [t.id, t] as const))('%s keeps photo and slot shapes close', (_, template) => {
    const photos = makePhotos(42, mixed);
    const m = matches(autoLayout(template, layoutById, photos, 'T'), photos);
    const mean = m.reduce((a, b) => a + b, 0) / m.length;
    // In "fill" mode this is the share of each photo that stays visible; in "fit" mode, how much of the slot it uses.
    expect(mean).toBeGreaterThan(0.8);
  });

  it.each(allTemplates.map((t) => [t.id, t] as const))('%s has good slots for both portrait and landscape photos', (_, template) => {
    const aspects = template.innerLayouts.flatMap((id) => photoSlots(layoutById.get(id)!).map((s) => s.w / s.h));
    expect(Math.max(...aspects)).toBeGreaterThanOrEqual(1.3); // a landscape slot
    expect(Math.min(...aspects)).toBeLessThanOrEqual(0.8); // a portrait slot
  });

  it('writes the title and date range on the cover', () => {
    const pages = autoLayout(loadTemplate('timeless-wedding'), layoutById, makePhotos(5, () => 'port23'), 'Anna & Ben');
    expect(pages[0].slots.title.text).toBe('Anna & Ben');
    expect(pages[0].slots.subtitle.text).toBe('June 2024');
  });

  it('avoids empty slots on the last page', () => {
    const template = loadTemplate('birthday-confetti');
    const pages = autoLayout(template, layoutById, makePhotos(13, () => 'land43'), 'T');
    const empty = pages.flatMap((p) => photoSlots(layoutById.get(p.layoutId)!).filter((s) => !p.slots[s.id]?.photoId));
    expect(empty.length).toBeLessThanOrEqual(1);
  });

  it.each(['modern-wedding', 'monochrome-portraits', 'wanderlust'])('%s keeps roughly chronological order', (id) => {
    const photos = makePhotos(60, mixed).reverse(); // input order must not matter
    const pages = autoLayout(loadTemplate(id), layoutById, photos, 'T');
    const pageOf = new Map<number, number>(); // photo number (= capture order) -> page
    pages.forEach((p, i) => Object.values(p.slots).forEach((s) => s.photoId && i > 0 && pageOf.set(Number(s.photoId.slice(1)), i)));
    // Photos may move a little for a better shape fit, but never far.
    for (const [a, pa] of pageOf) {
      for (const [b, pb] of pageOf) if (b - a >= 15) expect(pa).toBeLessThanOrEqual(pb);
    }
  });

  it('lays out 200 photos quickly', () => {
    const start = performance.now();
    autoLayout(loadTemplate('wanderlust'), layoutById, makePhotos(200, mixed), 'T');
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('assignPage', () => {
  it('puts each photo into the slot with the matching shape', () => {
    // five-mosaic: p1 is a wide landscape slot, the others are portrait.
    const layout = layoutById.get('five-mosaic')!;
    const photos = makePhotos(5, (i) => (i === 3 ? 'land43' : 'port23'));
    const { slots } = assignPage(layout, photos);
    expect(slots.p1.photoId).toBe('p3');
  });

  it('keeps date order when shapes are equal', () => {
    const layout = layoutById.get('four-grid')!;
    const { slots } = assignPage(layout, makePhotos(4, () => 'square'));
    expect([slots.p1.photoId, slots.p2.photoId, slots.p3.photoId, slots.p4.photoId]).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('beats one-by-one filling', () => {
    // A greedy fill would give the first (landscape) photo the first slot it likes and strand the next one.
    const layout = layoutById.get('three-hero-top')!; // p1 wide, p2/p3 landscape-ish
    const photos = makePhotos(3, (i) => (['land43', 'land169', 'land43'] as const)[i]);
    const { slots } = assignPage(layout, photos);
    expect(slots.p1.photoId).toBe('p1'); // the 16:9 photo gets the widest slot
  });
});

describe('dateRangeLabel', () => {
  const at = (iso: string): LayoutPhoto => ({ id: iso, width: 1, height: 1, takenAt: iso, createdAt: iso });
  it('formats ranges', () => {
    expect(dateRangeLabel([])).toBe('');
    expect(dateRangeLabel([at('2024-03-02T00:00:00Z'), at('2024-06-02T00:00:00Z')])).toBe('March – June 2024');
    expect(dateRangeLabel([at('2022-03-02T00:00:00Z'), at('2024-06-02T00:00:00Z')])).toBe('2022 – 2024');
  });
});
