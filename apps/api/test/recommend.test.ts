import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MOODS, OCCASIONS, type AlbumTemplate } from '@photo-book/shared';
import { computePhotoStats, recommend } from '../src/services/recommend';

const dir = path.resolve(import.meta.dirname, '../../../templates/albums');
const templates: AlbumTemplate[] = fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

const photos = (n: number, orientation: string, days: number) =>
  Array.from({ length: n }, (_, i) => ({
    orientation,
    dominantColor: '#808080',
    takenAt: new Date(Date.UTC(2024, 0, 1) + (i / n) * days * 86_400_000).toISOString(),
  }));

describe('recommend', () => {
  it('ranks templates made for the chosen occasion and mood first', () => {
    const result = recommend(templates, { occasion: 'wedding', mood: 'classic' }, computePhotoStats(photos(40, 'portrait', 0.5)));
    for (const r of result.slice(0, 5)) {
      const t = templates.find((x) => x.id === r.templateId)!;
      expect(t.occasions).toContain('wedding');
      expect(t.moods).toContain('classic');
    }
    expect(result[0].reasons.join(' ')).toMatch(/wedding/);
  });

  it('prefers travel templates for landscape photos spread over many days', () => {
    const result = recommend(templates, {}, computePhotoStats(photos(60, 'landscape', 14)));
    const top = templates.find((t) => t.id === result[0].templateId)!;
    expect(top.occasions).toContain('travel');
  });

  it('has templates for every occasion and mood', () => {
    for (const o of OCCASIONS) expect(templates.filter((t) => t.occasions.includes(o.id)).length).toBeGreaterThanOrEqual(2);
    for (const m of MOODS) expect(templates.filter((t) => t.moods.includes(m.id)).length).toBeGreaterThanOrEqual(5);
    expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length);
    expect(new Set(templates.map((t) => t.name)).size).toBe(templates.length);
  });

  it('works without photos or answers', () => {
    const result = recommend(templates, {}, computePhotoStats([]));
    expect(result).toHaveLength(templates.length);
  });
});
