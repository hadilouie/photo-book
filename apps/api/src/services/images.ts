import sharp from 'sharp';
import exifr from 'exifr';
import { orientationOf, type Orientation } from '@photo-book/shared';

export class UnsupportedImageError extends Error {}

const FORMATS: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

export interface ProcessedImage {
  mime: string;
  ext: string;
  width: number;
  height: number;
  orientation: Orientation;
  takenAt: string | null;
  dominantColor: string;
  exif: Record<string, unknown> | null;
  web: Buffer;
  thumb: Buffer;
}

/**
 * Validates the real file type (from its content, not its name), then creates
 * EXIF-rotated web and thumbnail versions. Derived files carry no metadata,
 * so GPS data never leaves the server in them.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new UnsupportedImageError('This file is not a readable image.');
  }
  const format = meta.format ? FORMATS[meta.format] : undefined;
  if (!format) {
    const hint = meta.format === 'heif' ? ' HEIC support is coming; please convert to JPEG for now.' : '';
    throw new UnsupportedImageError(`Unsupported image type. Use JPEG, PNG or WebP.${hint}`);
  }
  if (!meta.width || !meta.height) throw new UnsupportedImageError('The image has no dimensions.');

  // EXIF orientations 5–8 rotate the image by 90°, which swaps width and height.
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? meta.height : meta.width;
  const height = swap ? meta.width : meta.height;

  const [web, thumb] = await Promise.all([
    sharp(input)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer(),
    sharp(input)
      .rotate()
      .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer(),
  ]);

  const { dominant } = await sharp(thumb).stats();
  const dominantColor = '#' + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('');

  let exif: Record<string, unknown> | null = null;
  let takenAt: string | null = null;
  try {
    const data = await exifr.parse(input, { pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model'] });
    if (data) {
      const date = data.DateTimeOriginal ?? data.CreateDate;
      if (date instanceof Date && !Number.isNaN(date.getTime())) takenAt = date.toISOString();
      exif = { make: data.Make ?? null, model: data.Model ?? null };
    }
  } catch {
    // Missing or broken EXIF is normal (screenshots, edited images).
  }

  return {
    mime: format.mime,
    ext: format.ext,
    width,
    height,
    orientation: orientationOf(width, height),
    takenAt,
    dominantColor,
    exif,
    web,
    thumb,
  };
}
