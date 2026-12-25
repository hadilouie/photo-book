// Types and helpers shared by the frontend (apps/web) and the backend (apps/api).

export type Orientation = 'portrait' | 'landscape' | 'square';
export type SlotOrientation = Orientation | 'any';

export const OCCASIONS = [
  { id: 'wedding', label: 'Wedding' },
  { id: 'birthday', label: 'Birthday' },
  { id: 'travel', label: 'Travel' },
  { id: 'family', label: 'Family' },
  { id: 'baby', label: 'Baby' },
  { id: 'graduation', label: 'Graduation' },
  { id: 'portrait', label: 'Portraits' },
  { id: 'anniversary', label: 'Anniversary' },
  { id: 'holidays', label: 'Holidays & seasons' },
  { id: 'pets', label: 'Pets' },
  { id: 'year', label: 'Year in review' },
  { id: 'everyday', label: 'Everyday' },
] as const;
export type OccasionId = (typeof OCCASIONS)[number]['id'];

export const MOODS = [
  { id: 'classic', label: 'Classic' },
  { id: 'modern', label: 'Modern' },
  { id: 'playful', label: 'Playful' },
  { id: 'minimal', label: 'Minimal' },
] as const;
export type MoodId = (typeof MOODS)[number]['id'];

// ---------- Templates ----------

/**
 * How a photo sits in its slot:
 * - `fit`: the frame shrinks to the photo's shape, so the whole photo is visible (nothing is cut off).
 * - `fill`: the photo fills the whole slot and the overflow is cropped (used for full-bleed pages).
 */
export type PhotoFit = 'fit' | 'fill';

/** A slot on a page. Coordinates are percentages (0–100) of a square page. */
export interface LayoutSlot {
  id: string;
  kind: 'photo' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  /** For text slots. */
  role?: 'title' | 'subtitle' | 'caption';
  /** For photo slots: overrides the template's default fit (e.g. `fill` for full-bleed slots). */
  fit?: PhotoFit;
  /** Draw a translucent band behind a text slot (useful over full-bleed photos). */
  band?: boolean;
}

export interface PageLayout {
  id: string;
  name: string;
  slots: LayoutSlot[];
}

export type PhotoFrame = 'none' | 'border' | 'polaroid' | 'line';
export type Decoration = 'none' | 'confetti' | 'paper' | 'dots' | 'stripes' | 'grid' | 'frame';

export interface TemplateStyle {
  pageBackground: string;
  textColor: string;
  accentColor: string;
  headingFont: string;
  bodyFont: string;
  photoFrame: PhotoFrame;
  frameColor: string;
  /** Corner radius in % of page width. */
  photoRadius: number;
  photoShadow: boolean;
  decoration: Decoration;
  titleAlign: 'left' | 'center';
  /** Default fit for photo slots. Defaults to `fit` (whole photo visible). */
  photoFit?: PhotoFit;
}

export interface AlbumTemplate {
  id: string;
  name: string;
  description: string;
  occasions: string[];
  moods: string[];
  tags: string[];
  palette: string[];
  preferredOrientation: SlotOrientation;
  minPhotos: number;
  maxPhotos: number;
  coverLayout: string;
  innerLayouts: string[];
  style: TemplateStyle;
}

// ---------- Photos ----------

export interface PhotoDto {
  id: string;
  originalName: string;
  width: number;
  height: number;
  orientation: Orientation;
  takenAt: string | null;
  dominantColor: string | null;
  createdAt: string;
  thumbUrl: string;
  webUrl: string;
}

// ---------- Albums ----------

export interface SlotCrop {
  /** object-position in % (0–100). */
  x: number;
  y: number;
  /** 1 = fit, up to 4. */
  zoom: number;
}

export interface SlotContent {
  photoId?: string | null;
  text?: string;
  /** Only used in `fill` mode. */
  crop?: SlotCrop;
  /** The user's choice for this photo; overrides the slot and template defaults. */
  fit?: PhotoFit;
}

export interface AlbumPageDto {
  id: string;
  position: number;
  layoutId: string;
  slots: Record<string, SlotContent>;
}

export interface AlbumDto {
  id: string;
  title: string;
  templateId: string;
  status: 'draft' | 'published';
  createdAt: string;
  updatedAt: string;
  pages: AlbumPageDto[];
}

export interface AlbumSummaryDto {
  id: string;
  title: string;
  templateId: string;
  pageCount: number;
  photoCount: number;
  coverPhotoId: string | null;
  updatedAt: string;
}

export interface CreateAlbumRequest {
  templateId: string;
  title?: string;
  photoIds?: string[];
}

export interface UpdateAlbumRequest {
  title?: string;
  pages?: { layoutId: string; slots: Record<string, SlotContent> }[];
}

// ---------- Template previews ----------

/** A bundled sample photo used to preview templates. */
export interface SamplePhotoDto extends PhotoDto {
  author: string;
  source: string;
}

export type PreviewSource = 'sample' | 'mine';

export interface TemplatePreviewRequest {
  source?: PreviewSource;
  /** Change it to get a different selection of sample photos. */
  seed?: number;
  /** With source "mine": limit the preview to these photos. */
  photoIds?: string[];
}

export interface TemplatePreviewDto {
  /** May fall back to "sample" when the user has no photos. */
  source: PreviewSource;
  pages: AlbumPageDto[];
  photos: PhotoDto[];
}

// ---------- Recommendations ----------

export interface RecommendRequest {
  occasion?: string;
  mood?: string;
  photoIds?: string[];
}

export interface RecommendationDto {
  templateId: string;
  score: number;
  reasons: string[];
}

// ---------- Helpers ----------

export function orientationOf(width: number, height: number): Orientation {
  const ratio = width / height;
  if (ratio > 1.1) return 'landscape';
  if (ratio < 0.9) return 'portrait';
  return 'square';
}

/** Width / height of a slot. Pages are square, so the % sizes compare directly. */
export function slotAspect(slot: LayoutSlot): number {
  return slot.w / slot.h;
}

/**
 * How well two shapes match, from 0 to 1. In `fill` mode this is the fraction
 * of the photo that stays visible; in `fit` mode the fraction of the slot it covers.
 */
export function aspectMatch(a: number, b: number): number {
  return Math.min(a, b) / Math.max(a, b);
}

/** Deterministic shuffle: the same seed always gives the same order. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  // mulberry32
  let state = h >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Quick client-side fill of one layout's photo slots from a pool (best shape
 * match, no repeats). Used for small template thumbnails; full previews use
 * the server's auto-layout. Returns the slots and the photos left in the pool.
 */
export function fillLayout(
  layout: PageLayout,
  pool: readonly PhotoDto[],
): { slots: Record<string, SlotContent>; rest: PhotoDto[] } {
  const rest = [...pool];
  const slots: Record<string, SlotContent> = {};
  for (const slot of photoSlots(layout)) {
    if (rest.length === 0) break;
    let best = 0;
    rest.forEach((p, i) => {
      if (aspectMatch(p.width / p.height, slotAspect(slot)) > aspectMatch(rest[best].width / rest[best].height, slotAspect(slot))) best = i;
    });
    slots[slot.id] = { photoId: rest.splice(best, 1)[0].id };
  }
  return { slots, rest };
}

export function resolveFit(content: SlotContent | undefined, slot: LayoutSlot, style: TemplateStyle): PhotoFit {
  return content?.fit ?? slot.fit ?? style.photoFit ?? 'fit';
}

export function photoSlots(layout: PageLayout): LayoutSlot[] {
  return layout.slots.filter((s) => s.kind === 'photo');
}
