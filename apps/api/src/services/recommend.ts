import { MOODS, OCCASIONS, type AlbumTemplate, type RecommendationDto } from '@photo-book/shared';

export interface PhotoStats {
  count: number;
  portraitRatio: number;
  landscapeRatio: number;
  /** Average of the photos' dominant colours. */
  averageColor: [number, number, number] | null;
  /** Days between the first and the last dated photo. */
  spanDays: number | null;
}

interface StatPhoto {
  orientation: string;
  dominantColor: string | null;
  takenAt: string | null;
}

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

export function computePhotoStats(photos: StatPhoto[]): PhotoStats {
  const count = photos.length;
  if (count === 0) return { count, portraitRatio: 0, landscapeRatio: 0, averageColor: null, spanDays: null };

  const portraitRatio = photos.filter((p) => p.orientation === 'portrait').length / count;
  const landscapeRatio = photos.filter((p) => p.orientation === 'landscape').length / count;

  const colors = photos.map((p) => p.dominantColor).filter((c): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c));
  let averageColor: PhotoStats['averageColor'] = null;
  if (colors.length) {
    const sum = colors.map(hexToRgb).reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
    averageColor = [sum[0] / colors.length, sum[1] / colors.length, sum[2] / colors.length];
  }

  const times = photos
    .map((p) => (p.takenAt ? Date.parse(p.takenAt) : NaN))
    .filter((t) => !Number.isNaN(t))
    .sort((a, b) => a - b);
  const spanDays = times.length >= 2 ? (times[times.length - 1] - times[0]) / 86_400_000 : null;

  return { count, portraitRatio, landscapeRatio, averageColor, spanDays };
}

const labelOf = (list: readonly { id: string; label: string }[], id: string) =>
  list.find((x) => x.id === id)?.label ?? id;

/**
 * Version 1: rule-based, explainable scoring (spec FR-31).
 * Weights: occasion 40, mood 25, photo count 15, orientation 10, colour 10, date span 8.
 */
export function scoreTemplate(
  t: AlbumTemplate,
  input: { occasion?: string; mood?: string },
  stats: PhotoStats,
): RecommendationDto {
  let score = 0;
  const reasons: string[] = [];

  if (input.occasion && t.occasions.includes(input.occasion)) {
    score += 40;
    reasons.push(`Made for ${labelOf(OCCASIONS, input.occasion).toLowerCase()} albums`);
  }
  if (input.mood && t.moods.includes(input.mood)) {
    score += 25;
    reasons.push(`${labelOf(MOODS, input.mood)} style`);
  }

  if (stats.count > 0) {
    if (stats.count >= t.minPhotos && stats.count <= t.maxPhotos) {
      score += 15;
      reasons.push(`Fits your ${stats.count} photos (${t.minPhotos}–${t.maxPhotos})`);
    } else {
      const edge = stats.count < t.minPhotos ? t.minPhotos : t.maxPhotos;
      score -= Math.min(15, (Math.abs(stats.count - edge) / Math.max(edge, 1)) * 15);
    }

    if (t.preferredOrientation === 'landscape' && stats.landscapeRatio >= 0.6) {
      score += 10;
      reasons.push('Great for landscape photos');
    } else if (t.preferredOrientation === 'portrait' && stats.portraitRatio >= 0.6) {
      score += 10;
      reasons.push('Great for portrait photos');
    } else if (t.preferredOrientation === 'any' && stats.portraitRatio < 0.7 && stats.landscapeRatio < 0.7) {
      score += 4;
    }

    if (stats.averageColor) {
      const avg = stats.averageColor;
      const distance = Math.min(
        ...t.palette.map(hexToRgb).map((c) => Math.hypot(c[0] - avg[0], c[1] - avg[1], c[2] - avg[2])),
      );
      const similarity = 1 - distance / 441.7; // 441.7 = max RGB distance
      score += Math.round(similarity * 10);
      if (similarity > 0.8) reasons.push('Colours match your photos');
    }

    if (stats.spanDays !== null) {
      if (stats.spanDays >= 3 && t.occasions.includes('travel')) {
        score += 8;
        reasons.push(`Your photos span ${Math.round(stats.spanDays)} days, like a journey`);
      } else if (
        stats.spanDays <= 1 &&
        t.occasions.some((o) => ['wedding', 'birthday', 'graduation'].includes(o))
      ) {
        score += 3;
        reasons.push('Your photos are from a single event');
      }
    }
  }

  return { templateId: t.id, score: Math.round(score), reasons };
}

export function recommend(
  templates: AlbumTemplate[],
  input: { occasion?: string; mood?: string },
  stats: PhotoStats,
): RecommendationDto[] {
  return templates.map((t) => scoreTemplate(t, input, stats)).sort((a, b) => b.score - a.score);
}
