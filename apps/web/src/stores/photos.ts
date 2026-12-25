import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { PhotoDto } from '@photo-book/shared';
import { api, errorMessage } from '@/api/client';

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const PARALLEL_UPLOADS = 3;

export interface UploadItem {
  id: string;
  file: File;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error: string | null;
}

export const usePhotosStore = defineStore('photos', () => {
  const photos = ref<PhotoDto[]>([]);
  const loaded = ref(false);
  const uploads = ref<UploadItem[]>([]);
  /** Called with each photo that finishes uploading. */
  const listeners = new Set<(p: PhotoDto) => void>();
  let active = 0;

  const byId = computed(() => new Map(photos.value.map((p) => [p.id, p])));
  const busy = computed(() => uploads.value.some((u) => u.status === 'queued' || u.status === 'uploading'));

  async function load(force = false) {
    if (loaded.value && !force) return;
    photos.value = await api.listPhotos();
    loaded.value = true;
  }

  function validate(file: File): string | null {
    if (!ACCEPTED_TYPES.includes(file.type)) return 'Unsupported type. Use JPEG, PNG or WebP.';
    if (file.size > MAX_FILE_BYTES) return 'File is larger than 20 MB.';
    return null;
  }

  function enqueue(files: File[]) {
    for (const file of files) {
      const error = validate(file);
      uploads.value.push({
        id: crypto.randomUUID(),
        file,
        progress: 0,
        status: error ? 'error' : 'queued',
        error,
      });
    }
    pump();
  }

  function pump() {
    while (active < PARALLEL_UPLOADS) {
      const next = uploads.value.find((u) => u.status === 'queued');
      if (!next) return;
      active++;
      run(next).finally(() => {
        active--;
        pump();
      });
    }
  }

  async function run(item: UploadItem) {
    item.status = 'uploading';
    item.error = null;
    try {
      const photo = await api.uploadPhoto(item.file, (f) => (item.progress = f));
      photos.value.unshift(photo);
      item.status = 'done';
      item.progress = 1;
      listeners.forEach((fn) => fn(photo));
    } catch (e) {
      item.status = 'error';
      item.error = errorMessage(e);
    }
  }

  function retry(id: string) {
    const item = uploads.value.find((u) => u.id === id);
    if (item && !validate(item.file)) {
      item.status = 'queued';
      item.progress = 0;
      pump();
    }
  }

  function clearFinished() {
    uploads.value = uploads.value.filter((u) => u.status === 'queued' || u.status === 'uploading');
  }

  async function remove(id: string) {
    await api.deletePhoto(id);
    photos.value = photos.value.filter((p) => p.id !== id);
  }

  function onUploaded(fn: (p: PhotoDto) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { photos, loaded, uploads, byId, busy, load, enqueue, retry, clearFinished, remove, onUploaded };
});
