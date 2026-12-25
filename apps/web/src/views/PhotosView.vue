<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { errorMessage } from '@/api/client';
import { usePhotosStore } from '@/stores/photos';
import PhotoUploader from '@/components/PhotoUploader.vue';

const store = usePhotosStore();
const error = ref<string | null>(null);
onMounted(() => store.load().catch((e) => (error.value = errorMessage(e))));

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'No date';

async function remove(id: string) {
  if (!confirm('Delete this photo? It will also be removed from your albums.')) return;
  try {
    await store.remove(id);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-stone-900">My photos</h1>
        <p class="text-sm text-stone-500">{{ store.photos.length }} photos</p>
      </div>
      <RouterLink v-if="store.photos.length" to="/create" class="btn-primary">Create an album</RouterLink>
    </div>

    <div class="mt-6"><PhotoUploader /></div>

    <p v-if="error" class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <div v-if="store.photos.length" class="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      <figure v-for="p in store.photos" :key="p.id" class="group relative overflow-hidden rounded-xl bg-stone-200">
        <img :src="p.thumbUrl" :alt="p.originalName" class="aspect-square w-full object-cover" loading="lazy" />
        <figcaption
          class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 text-[11px] text-white"
        >
          {{ formatDate(p.takenAt) }} · {{ p.orientation }}
        </figcaption>
        <button
          class="absolute top-1.5 right-1.5 rounded-full bg-white/90 p-1.5 text-stone-700 opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100"
          aria-label="Delete photo"
          @click="remove(p.id)"
        >
          <svg class="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 7h12M9 7V4h6v3m-7 4v6m4-6v6m4-10l-1 13H7L6 7" />
          </svg>
        </button>
      </figure>
    </div>
    <p v-else-if="store.loaded" class="mt-8 text-center text-stone-500">No photos yet. Upload some to get started.</p>
  </div>
</template>
