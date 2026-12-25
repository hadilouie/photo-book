<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import type { AlbumSummaryDto } from '@photo-book/shared';
import { api, errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';

const catalog = useCatalogStore();
const albums = ref<AlbumSummaryDto[]>([]);
const loaded = ref(false);
const error = ref<string | null>(null);

onMounted(async () => {
  try {
    const [list] = await Promise.all([api.listAlbums(), catalog.load()]);
    albums.value = list;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loaded.value = true;
  }
});

async function remove(a: AlbumSummaryDto) {
  if (!confirm(`Delete the album "${a.title}"? Your photos are kept.`)) return;
  try {
    await api.deleteAlbum(a.id);
    albums.value = albums.value.filter((x) => x.id !== a.id);
  } catch (e) {
    error.value = errorMessage(e);
  }
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <div class="flex items-end justify-between gap-4">
      <h1 class="text-2xl font-bold text-stone-900">My albums</h1>
      <RouterLink to="/create" class="btn-primary">New album</RouterLink>
    </div>
    <p v-if="error" class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <div v-if="albums.length" class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      <article v-for="a in albums" :key="a.id" class="card overflow-hidden">
        <RouterLink :to="`/albums/${a.id}`" class="block">
          <div
            class="aspect-square w-full bg-stone-200"
            :style="{ background: catalog.templateById.get(a.templateId)?.style.pageBackground }"
          >
            <img v-if="a.coverPhotoId" :src="`/api/photos/${a.coverPhotoId}/thumb`" alt="" class="size-full object-cover" />
          </div>
        </RouterLink>
        <div class="p-4">
          <RouterLink :to="`/albums/${a.id}`" class="font-semibold text-stone-900 hover:text-rose-700">{{ a.title }}</RouterLink>
          <p class="mt-1 text-xs text-stone-500">
            {{ catalog.templateById.get(a.templateId)?.name ?? a.templateId }} · {{ a.pageCount }} pages ·
            {{ a.photoCount }} photos
          </p>
          <div class="mt-3 flex items-center justify-between">
            <span class="text-xs text-stone-400">Edited {{ formatDate(a.updatedAt) }}</span>
            <button class="text-xs font-medium text-stone-500 hover:text-rose-700" @click="remove(a)">Delete</button>
          </div>
        </div>
      </article>
    </div>
    <div v-else-if="loaded && !error" class="mt-16 text-center text-stone-500">
      <p>You have no albums yet.</p>
      <RouterLink to="/create" class="btn-primary mt-4">Create your first album</RouterLink>
    </div>
  </div>
</template>
