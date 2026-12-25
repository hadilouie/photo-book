import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { FastifyInstance } from 'fastify';
import type {
  AlbumDto,
  AlbumSummaryDto,
  AlbumTemplate,
  PhotoDto,
  RecommendationDto,
  SamplePhotoDto,
  TemplatePreviewDto,
} from '@photo-book/shared';
import { buildApp } from '../src/app';

let app: FastifyInstance;
let base: string;
let dataDir: string;
let cookie = '';

async function call<T>(method: string, url: string, body?: unknown, useCookie = true) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(useCookie && cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T, res };
}

async function upload(buf: Buffer, name: string) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/jpeg' }), name);
  const res = await fetch(base + '/api/photos', { method: 'POST', body: form, headers: cookie ? { cookie } : {} });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && !cookie) cookie = setCookie.split(';')[0];
  return { status: res.status, body: (await res.json()) as PhotoDto };
}

const jpeg = (w: number, h: number, color: string) =>
  sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg().toBuffer();

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-book-test-'));
  app = await buildApp({ logger: false, dataDir, dbFile: path.join(dataDir, 'test.db'), webDistDir: path.join(dataDir, 'none') });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('API', () => {
  const uploaded: PhotoDto[] = [];

  it('lists templates and layouts', async () => {
    const t = await call<unknown[]>('GET', '/api/templates');
    const l = await call<unknown[]>('GET', '/api/layouts');
    expect(t.status).toBe(200);
    expect(t.body.length).toBe(fs.readdirSync(path.resolve(import.meta.dirname, '../../../templates/albums')).length);
    expect(t.body.length).toBeGreaterThanOrEqual(50);
    expect(l.body.length).toBeGreaterThan(10);
  });

  it('uploads photos and creates thumbnails', async () => {
    for (const [w, h, c] of [
      [1200, 800, '#3366aa'],
      [800, 1200, '#aa6633'],
      [1000, 1000, '#33aa66'],
      [1600, 900, '#222222'],
    ] as const) {
      const r = await upload(await jpeg(w, h, c), `${w}x${h}.jpg`);
      expect(r.status).toBe(201);
      uploaded.push(r.body);
    }
    expect(uploaded.map((p) => p.orientation)).toEqual(['landscape', 'portrait', 'square', 'landscape']);

    const thumb = await fetch(base + uploaded[0].thumbUrl, { headers: { cookie } });
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get('content-type')).toBe('image/jpeg');
    const meta = await sharp(Buffer.from(await thumb.arrayBuffer())).metadata();
    expect(meta.width).toBe(480);
  });

  it('serves sample photos for previews, and nothing else', async () => {
    const list = await call<SamplePhotoDto[]>('GET', '/api/samples');
    expect(list.body.length).toBeGreaterThanOrEqual(24);
    expect(list.body[0].author).toBeTruthy();
    const img = await fetch(base + list.body[0].thumbUrl);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    for (const bad of ['samples.json', '..%2F..%2Fpackage.json', 'sample-99.jpg', 'README.md']) {
      expect((await fetch(`${base}/api/samples/${bad}`)).status).toBe(404);
    }
  });

  it('previews a template with sample photos', async () => {
    const a = await call<TemplatePreviewDto>('POST', '/api/templates/wanderlust/preview', {});
    expect(a.status).toBe(200);
    expect(a.body.source).toBe('sample');
    expect(a.body.pages[0].layoutId).toBe('cover-full');
    expect(a.body.pages[0].slots.title.text).toBe('Wanderlust');
    const placed = a.body.pages.flatMap((p) => Object.values(p.slots).map((s) => s.photoId)).filter(Boolean);
    expect(new Set(placed)).toEqual(new Set(a.body.photos.map((p) => p.id)));

    const same = await call<TemplatePreviewDto>('POST', '/api/templates/wanderlust/preview', { seed: 0 });
    expect(same.body.photos.map((p) => p.id)).toEqual(a.body.photos.map((p) => p.id));
    const other = await call<TemplatePreviewDto>('POST', '/api/templates/wanderlust/preview', { seed: 7 });
    expect(other.body.photos.map((p) => p.id)).not.toEqual(a.body.photos.map((p) => p.id));

    expect((await call('POST', '/api/templates/nope/preview', {})).status).toBe(404);
  });

  it('previews a template with the user’s own photos, privately', async () => {
    const mine = await call<TemplatePreviewDto>('POST', '/api/templates/family-moments/preview', { source: 'mine' });
    expect(mine.body.source).toBe('mine');
    expect(new Set(mine.body.photos.map((p) => p.id))).toEqual(new Set(uploaded.map((p) => p.id)));

    const subset = await call<TemplatePreviewDto>('POST', '/api/templates/family-moments/preview', {
      source: 'mine',
      photoIds: [uploaded[0].id],
    });
    expect(subset.body.photos.map((p) => p.id)).toEqual([uploaded[0].id]);

    // Another session has no photos: it falls back to samples and never sees ours.
    const stranger = await call<TemplatePreviewDto>('POST', '/api/templates/family-moments/preview', { source: 'mine' }, false);
    expect(stranger.body.source).toBe('sample');
    expect(stranger.body.photos.some((p) => uploaded.some((u) => u.id === p.id))).toBe(false);
  });

  it('rejects files that are not images', async () => {
    const r = await upload(Buffer.from('definitely not an image'), 'fake.jpg');
    expect(r.status).toBe(415);
  });

  it('keeps photos private to their session', async () => {
    const other = await fetch(base + uploaded[0].thumbUrl);
    expect(other.status).toBe(404);
    const list = await call<PhotoDto[]>('GET', '/api/photos', undefined, false);
    expect(list.body).toEqual([]);
  });

  it('recommends templates', async () => {
    const r = await call<RecommendationDto[]>('POST', '/api/recommendations', { occasion: 'birthday' });
    expect(r.status).toBe(200);
    const templates = (await call<AlbumTemplate[]>('GET', '/api/templates')).body;
    const top = templates.find((t) => t.id === r.body[0].templateId)!;
    expect(top.occasions).toContain('birthday');
  });

  let album: AlbumDto;

  it('creates an album with auto-layout', async () => {
    const r = await call<AlbumDto>('POST', '/api/albums', { templateId: 'family-moments', title: 'Our summer' });
    expect(r.status).toBe(201);
    album = r.body;
    const placed = album.pages.flatMap((p) => Object.values(p.slots).map((s) => s.photoId)).filter(Boolean);
    expect(new Set(placed)).toEqual(new Set(uploaded.map((p) => p.id)));
    expect(album.pages[0].slots.title.text).toBe('Our summer');
  });

  it('updates an album and ignores photos the user does not own', async () => {
    const pages = album.pages.map((p) => ({ layoutId: p.layoutId, slots: p.slots }));
    const firstPhotoSlot = Object.keys(pages[1].slots).find((k) => 'photoId' in pages[1].slots[k])!;
    pages[1].slots[firstPhotoSlot] = { photoId: 'not-mine', crop: { x: 10, y: 10, zoom: 2 } };
    pages[0].slots.p1 = { ...pages[0].slots.p1, fit: 'fit' };
    const r = await call<AlbumDto>('PUT', `/api/albums/${album.id}`, { title: 'Renamed', pages });
    expect(r.status).toBe(200);
    expect(r.body.title).toBe('Renamed');
    expect(r.body.pages[1].slots[firstPhotoSlot].photoId).toBeNull();
    expect(r.body.pages[0].slots.p1.fit).toBe('fit');

    const badFit = await call('PUT', `/api/albums/${album.id}`, { pages: [{ ...pages[0], slots: { p1: { fit: 'stretch' } } }] });
    expect(badFit.status).toBe(400);

    const bad = await call('PUT', `/api/albums/${album.id}`, { pages: [{ layoutId: 'nope', slots: {} }] });
    expect(bad.status).toBe(400);
  });

  it('lists albums and removes deleted photos from them', async () => {
    const del = await call('DELETE', `/api/photos/${uploaded[1].id}`);
    expect(del.status).toBe(204);
    const r = await call<AlbumDto>('GET', `/api/albums/${album.id}`);
    const placed = r.body.pages.flatMap((p) => Object.values(p.slots).map((s) => s.photoId));
    expect(placed).not.toContain(uploaded[1].id);

    const list = await call<AlbumSummaryDto[]>('GET', '/api/albums');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].title).toBe('Renamed');
  });

  it('re-runs auto-layout and deletes albums', async () => {
    const r = await call<AlbumDto>('POST', `/api/albums/${album.id}/relayout`);
    expect(r.status).toBe(200);
    const del = await call('DELETE', `/api/albums/${album.id}`);
    expect(del.status).toBe(204);
    const gone = await call('GET', `/api/albums/${album.id}`);
    expect(gone.status).toBe(404);
  });
});
