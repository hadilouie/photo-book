import {
  aspectMatch,
  photoSlots,
  slotAspect,
  type AlbumTemplate,
  type LayoutSlot,
  type PageLayout,
  type SlotContent,
} from '@photo-book/shared';

export interface LayoutPhoto {
  id: string;
  width: number;
  height: number;
  takenAt: string | null;
  createdAt: string;
}

export interface DraftPage {
  layoutId: string;
  slots: Record<string, SlotContent>;
}

const timeOf = (p: LayoutPhoto) => Date.parse(p.takenAt ?? p.createdAt) || 0;
const aspectOf = (p: LayoutPhoto) => p.width / p.height;

/** How well a photo's shape matches a slot's shape (1 = identical, nothing cropped or left empty). */
export function photoSlotMatch(photo: LayoutPhoto, slot: LayoutSlot): number {
  return aspectMatch(aspectOf(photo), slotAspect(slot));
}

/**
 * Minimum-cost assignment (Hungarian algorithm, O(n²m)).
 * `cost` has n rows and m columns with n ≤ m; returns the column for each row.
 */
export function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  const m = n ? cost[0].length : 0;
  if (n === 0) return [];
  if (n > m) throw new Error('hungarian: more rows than columns');
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(m + 1).fill(0);
  const p = new Array<number>(m + 1).fill(0); // p[j] = row matched to column j (1-based, 0 = none)
  const way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(m + 1).fill(Infinity);
    const used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const result = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) result[p[j] - 1] = j - 1;
  return result;
}

/** Prefer earlier photos from the pool, so date order is mostly kept. Per position in the pool. */
const LATER_PHOTO_PENALTY = 0.04;
/** Inside a page, prefer photo order to follow slot (reading) order. Only breaks near-ties. */
const READING_ORDER_PENALTY = 0.005;
/** Bonus per time a photo has already been passed over, so nothing is postponed for long. */
const SKIPPED_BONUS = 0.25;

/**
 * Fills the photo slots of `layout` with the best-matching photos from `pool`
 * (the next photos in date order). Uses an optimal assignment, so it can pick
 * a slightly later photo when its shape fits much better.
 * Returns the slot contents, the ids used, and the page score: the mean shape
 * match over all photo slots, where an empty slot counts as 0.
 */
export function assignPage(layout: PageLayout, pool: LayoutPhoto[], skips: Map<string, number> = new Map()) {
  const slotsList = photoSlots(layout);
  const slots: Record<string, SlotContent> = {};
  for (const slot of slotsList) slots[slot.id] = { photoId: null };
  if (slotsList.length === 0 || pool.length === 0) return { slots, used: [] as string[], score: 0 };

  const match = slotsList.map((s) => pool.map((p) => photoSlotMatch(p, s)));
  const value = (s: number, i: number) =>
    match[s][i] -
    i * LATER_PHOTO_PENALTY +
    (skips.get(pool[i].id) ?? 0) * SKIPPED_BONUS -
    Math.abs(i - s) * READING_ORDER_PENALTY;

  // The algorithm minimises cost and needs rows ≤ columns.
  const pairs: [slot: number, photo: number][] = [];
  if (slotsList.length <= pool.length) {
    hungarian(slotsList.map((_, s) => pool.map((_, i) => -value(s, i)))).forEach((i, s) => pairs.push([s, i]));
  } else {
    hungarian(pool.map((_, i) => slotsList.map((_, s) => -value(s, i)))).forEach((s, i) => pairs.push([s, i]));
  }

  let total = 0;
  const used: string[] = [];
  for (const [s, i] of pairs) {
    slots[slotsList[s].id] = { photoId: pool[i].id };
    used.push(pool[i].id);
    total += match[s][i];
  }
  return { slots, used, score: total / slotsList.length };
}

function withTexts(layout: PageLayout, slots: Record<string, SlotContent>, texts: Partial<Record<string, string>>) {
  for (const slot of layout.slots) {
    if (slot.kind === 'text') slots[slot.id] = { text: texts[slot.role ?? 'caption'] ?? '' };
  }
  return slots;
}

/** "June 2024", "March – June 2024" or "2022 – 2024", from the photos' capture dates. */
export function dateRangeLabel(photos: LayoutPhoto[]): string {
  const dates = photos
    .map((p) => (p.takenAt ? new Date(p.takenAt) : null))
    .filter((d): d is Date => !!d && !Number.isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  if (dates.length === 0) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  const month = (d: Date) => d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  const fy = first.getUTCFullYear();
  const ly = last.getUTCFullYear();
  if (fy !== ly) return `${fy} – ${ly}`;
  if (first.getUTCMonth() === last.getUTCMonth()) return `${month(first)} ${fy}`;
  return `${month(first)} – ${month(last)} ${fy}`;
}

// Weights for choosing the layout of each inner page.
const W_MATCH = 20; // mean shape match (0–1) × this
const W_EMPTY_SLOT = 10; // per slot left empty
const W_REPEAT = 4; // same layout as the previous page
const W_ROTATION = 3; // the template's next layout in turn, for variety
/** How many extra upcoming photos a page may choose from. */
const LOOKAHEAD = 4;
/** A photo is passed over at most this many times before it must be placed. */
const MAX_SKIPS = 2;

/**
 * Builds an album: a cover page and as many inner pages as needed.
 * For each inner page, every layout of the template is tried on the next
 * photos (in date order) and the best one is chosen. Shape match dominates the
 * score, so photos are cropped (fill) or framed with empty space (fit) as
 * little as possible; variety breaks ties.
 */
export function autoLayout(
  template: AlbumTemplate,
  layoutById: Map<string, PageLayout>,
  photos: LayoutPhoto[],
  title: string,
): DraftPage[] {
  const cover = layoutById.get(template.coverLayout);
  if (!cover) throw new Error(`Unknown cover layout ${template.coverLayout}`);
  const inner = template.innerLayouts
    .map((id) => layoutById.get(id))
    .filter((l): l is PageLayout => !!l && photoSlots(l).length > 0);
  if (inner.length === 0) throw new Error(`Template ${template.id} has no usable inner layouts`);

  const remaining = [...photos].sort((a, b) => timeOf(a) - timeOf(b));
  const texts = { title, subtitle: dateRangeLabel(remaining), caption: '' };
  const pages: DraftPage[] = [];

  // Cover: the best-matching photo for each cover slot, preferring higher resolution.
  const coverPhotos: LayoutPhoto[] = [];
  for (const slot of photoSlots(cover)) {
    if (remaining.length === 0) break;
    let bestIndex = 0;
    let best = -Infinity;
    remaining.forEach((p, i) => {
      const score = photoSlotMatch(p, slot) * W_MATCH + Math.log10(p.width * p.height);
      if (score > best) {
        best = score;
        bestIndex = i;
      }
    });
    coverPhotos.push(remaining.splice(bestIndex, 1)[0]);
  }
  pages.push({ layoutId: cover.id, slots: withTexts(cover, assignPage(cover, coverPhotos).slots, texts) });

  let turn = 0;
  let previous: string | null = null;
  const skips = new Map<string, number>();
  while (remaining.length > 0) {
    let best: { layout: PageLayout; total: number; used: string[]; slots: Record<string, SlotContent> } | null = null;
    inner.forEach((layout, index) => {
      const n = photoSlots(layout).length;
      const pool = remaining.slice(0, n + LOOKAHEAD);
      const { score, slots, used } = assignPage(layout, pool, skips);
      let total = score * W_MATCH;
      if (n > remaining.length) total -= (n - remaining.length) * W_EMPTY_SLOT;
      if (layout.id === previous) total -= W_REPEAT;
      if (index === turn % inner.length) total += W_ROTATION;
      // Don't pick a layout that passes over a photo that has already waited too long.
      const leftBehind = pool.findIndex((p) => !used.includes(p.id));
      const lastUsed = Math.max(...used.map((id) => pool.findIndex((p) => p.id === id)));
      if (leftBehind >= 0 && leftBehind < lastUsed && (skips.get(pool[leftBehind].id) ?? 0) >= MAX_SKIPS) {
        total -= 1000;
      }
      if (!best || total > best.total) best = { layout, total, used, slots };
    });
    const chosen = best!;
    const usedSet = new Set(chosen.used);
    const lastUsed = Math.max(...remaining.map((p, i) => (usedSet.has(p.id) ? i : -1)));
    // Photos before the last one used that stayed behind were skipped on this page.
    for (let i = 0; i < lastUsed; i++) {
      const id = remaining[i].id;
      if (!usedSet.has(id)) skips.set(id, (skips.get(id) ?? 0) + 1);
    }
    for (let i = remaining.length - 1; i >= 0; i--) if (usedSet.has(remaining[i].id)) remaining.splice(i, 1);
    pages.push({ layoutId: chosen.layout.id, slots: withTexts(chosen.layout, chosen.slots, { caption: '' }) });
    previous = chosen.layout.id;
    turn++;
  }

  // An album always has at least one inner page to work with.
  if (pages.length === 1) {
    pages.push({ layoutId: inner[0].id, slots: withTexts(inner[0], assignPage(inner[0], []).slots, {}) });
  }
  return pages;
}
