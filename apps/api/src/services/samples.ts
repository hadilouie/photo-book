import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { orientationOf, seededShuffle, type SamplePhotoDto } from '@photo-book/shared';

const sampleSchema = z.object({
  id: z.string().regex(/^sample-\d{2}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  takenAt: z.string(),
  dominantColor: z.string(),
  author: z.string(),
  source: z.string(),
});

/** Bundled sample photos (templates/samples) used to preview templates. */
export class SampleLibrary {
  readonly photos: SamplePhotoDto[];
  private readonly files: Set<string>;

  constructor(private readonly dir: string) {
    const manifest = path.join(dir, 'samples.json');
    const raw = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : [];
    const samples = z.array(sampleSchema).parse(raw);
    this.photos = samples.map((s) => ({
      id: s.id,
      originalName: `Photo by ${s.author}`,
      width: s.width,
      height: s.height,
      orientation: orientationOf(s.width, s.height),
      takenAt: s.takenAt,
      dominantColor: s.dominantColor,
      createdAt: s.takenAt,
      thumbUrl: `/api/samples/${s.id}.thumb.jpg`,
      webUrl: `/api/samples/${s.id}.jpg`,
      author: s.author,
      source: s.source,
    }));
    this.files = new Set(samples.flatMap((s) => [`${s.id}.jpg`, `${s.id}.thumb.jpg`]));
  }

  /** Absolute path of a sample file, or null if the name is not one of ours. */
  filePath(name: string): string | null {
    return this.files.has(name) ? path.join(this.dir, name) : null;
  }

  /** A stable, template-specific selection; a different seed gives a different one. */
  pick(templateId: string, seed: number, count: number): SamplePhotoDto[] {
    return seededShuffle(this.photos, `${templateId}:${seed}`).slice(0, count);
  }
}
