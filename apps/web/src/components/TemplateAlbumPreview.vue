<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { PreviewSource, TemplatePreviewDto } from '@photo-book/shared';
import { api, errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';
import AlbumPage from './AlbumPage.vue';

/**
 * Book-style preview of a whole template: a full album laid out by the
 * server's auto-layout engine, with sample photos or the user's own photos.
 * Nothing is saved.
 */
const props = withDefaults(
  defineProps<{
    templateId: string;
    initialSource?: PreviewSource;
    /** Limit "my photos" to these (e.g. the photos selected in the create wizard). */
    photoIds?: string[];
    /** Number of the user's own photos available; 0 disables "My photos". */
    ownPhotoCount?: number;
  }>(),
  { initialSource: 'sample', photoIds: undefined, ownPhotoCount: 0 },
);

const catalog = useCatalogStore();
const template = computed(() => catalog.templateById.get(props.templateId));

const source = ref<PreviewSource>(props.ownPhotoCount > 0 ? props.initialSource : 'sample');
const seed = ref(0);
const data = ref<TemplatePreviewDto | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const spreadIndex = ref(0);

let requestId = 0;
async function load() {
  const id = ++requestId;
  loading.value = true;
  error.value = null;
  try {
    const result = await api.previewTemplate(props.templateId, {
      source: source.value,
      seed: seed.value,
      photoIds: source.value === 'mine' ? props.photoIds : undefined,
    });
    if (id !== requestId) return; // a newer request superseded this one
    data.value = result;
    source.value = result.source;
    spreadIndex.value = Math.min(spreadIndex.value, spreads.value.length - 1);
  } catch (e) {
    if (id === requestId) error.value = errorMessage(e);
  } finally {
    if (id === requestId) loading.value = false;
  }
}

watch(
  () => props.templateId,
  () => {
    seed.value = 0;
    spreadIndex.value = 0;
    load();
  },
  { immediate: true },
);

function setSource(next: PreviewSource) {
  if (next === source.value || (next === 'mine' && props.ownPhotoCount === 0)) return;
  source.value = next;
  spreadIndex.value = 0;
  load();
}

function shuffle() {
  seed.value = (seed.value + 1) % 1_000_000;
  load();
}

// ---------- Spreads (two pages side by side, like an open book) ----------

const wide = ref(false);
let media: MediaQueryList | undefined;
const onMedia = () => {
  const page = currentPages.value[0];
  wide.value = !!media?.matches;
  // Stay on the same page when switching between single pages and spreads.
  if (page !== undefined) spreadIndex.value = spreads.value.findIndex((s) => s.includes(page));
};
onMounted(() => {
  media = window.matchMedia('(min-width: 1024px)');
  wide.value = media.matches;
  media.addEventListener('change', onMedia);
});
onBeforeUnmount(() => media?.removeEventListener('change', onMedia));

/** Page indexes per view: the cover alone, then pairs (1–2, 3–4, …) on wide screens. */
const spreads = computed<number[][]>(() => {
  const n = data.value?.pages.length ?? 0;
  if (n === 0) return [[]];
  if (!wide.value) return Array.from({ length: n }, (_, i) => [i]);
  const result: number[][] = [[0]];
  for (let i = 1; i < n; i += 2) result.push(i + 1 < n ? [i, i + 1] : [i]);
  return result;
});
const currentPages = computed(() => spreads.value[spreadIndex.value] ?? []);
const photoMap = computed(() => new Map((data.value?.photos ?? []).map((p) => [p.id, p])));

function go(index: number) {
  spreadIndex.value = Math.max(0, Math.min(spreads.value.length - 1, index));
}
function goToPage(page: number) {
  go(spreads.value.findIndex((s) => s.includes(page)));
}

const pageLabel = (i: number) => (i === 0 ? 'Cover' : `Page ${i}`);
const positionLabel = computed(() => {
  const pages = currentPages.value;
  if (!pages.length) return '';
  const names = pages.map(pageLabel);
  return names.length === 1 ? names[0] : `Pages ${pages[0]}–${pages[pages.length - 1]}`;
});

function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement;
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
  if (e.key === 'ArrowRight') go(spreadIndex.value + 1);
  else if (e.key === 'ArrowLeft') go(spreadIndex.value - 1);
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div v-if="template" class="space-y-4">
    <!-- Controls -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="grid grid-cols-2 gap-1 rounded-lg bg-stone-200/70 p-1" role="radiogroup" aria-label="Photos to preview with">
        <button
          role="radio"
          :aria-checked="source === 'sample'"
          class="rounded-md px-3 py-1.5 text-sm font-semibold transition"
          :class="source === 'sample' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'"
          @click="setSource('sample')"
        >
          Sample photos
        </button>
        <button
          role="radio"
          :aria-checked="source === 'mine'"
          :disabled="ownPhotoCount === 0"
          :title="ownPhotoCount === 0 ? 'Upload photos to preview this template with your own' : ''"
          class="rounded-md px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"
          :class="source === 'mine' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'"
          @click="setSource('mine')"
        >
          My photos<span v-if="ownPhotoCount" class="font-normal text-stone-400"> ({{ photoIds?.length ?? ownPhotoCount }})</span>
        </button>
      </div>
      <div class="flex items-center gap-3">
        <span v-if="loading" class="text-xs text-stone-400">Updating…</span>
        <button v-if="source === 'sample'" class="btn-secondary py-1.5" :disabled="loading" @click="shuffle">
          <svg class="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h5M20 20v-5h-5M5.5 15a7 7 0 0012.1 2.5M18.5 9A7 7 0 006.4 6.5" />
          </svg>
          Shuffle photos
        </button>
      </div>
    </div>

    <p v-if="error" class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <!-- Book -->
    <div class="rounded-2xl bg-stone-200/60 px-2 py-6 sm:px-6">
      <div class="flex items-center gap-2 sm:gap-4">
        <button class="btn-ghost shrink-0 rounded-full p-2" :disabled="spreadIndex === 0" aria-label="Previous page" @click="go(spreadIndex - 1)">
          <svg class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div class="min-w-0 flex-1">
          <div
            v-if="data"
            :key="`${spreadIndex}-${seed}-${source}`"
            class="spread mx-auto flex justify-center"
            :class="wide ? 'max-w-[1040px]' : 'max-w-[560px]'"
            :style="{ opacity: loading ? 0.6 : 1 }"
          >
            <div v-for="i in currentPages" :key="i" :class="wide ? 'w-1/2' : 'w-full'">
              <AlbumPage
                v-if="catalog.layoutById.get(data.pages[i].layoutId)"
                :layout="catalog.layoutById.get(data.pages[i].layoutId)!"
                :page-style="template.style"
                :slots="data.pages[i].slots"
                :photos="photoMap"
                class="shadow-xl"
                :class="wide && currentPages.length === 2 ? (i === currentPages[0] ? 'rounded-l' : 'rounded-r') : 'rounded'"
              />
            </div>
          </div>
          <div v-else class="mx-auto aspect-square max-w-[560px] animate-pulse rounded bg-stone-300/60" />
          <p class="mt-3 text-center text-sm text-stone-500">
            {{ positionLabel }}<template v-if="data"> · {{ data.pages.length }} pages, {{ data.photos.length }} photos</template>
          </p>
        </div>
        <button
          class="btn-ghost shrink-0 rounded-full p-2"
          :disabled="spreadIndex >= spreads.length - 1"
          aria-label="Next page"
          @click="go(spreadIndex + 1)"
        >
          <svg class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>

      <!-- Page strip -->
      <div v-if="data" class="mt-5 flex gap-2 overflow-x-auto px-1 pb-2">
        <button
          v-for="(p, i) in data.pages"
          :key="p.id"
          class="w-16 shrink-0 rounded-sm transition sm:w-20"
          :class="currentPages.includes(i) ? 'ring-3 ring-rose-500 ring-offset-2 ring-offset-stone-200' : 'opacity-60 hover:opacity-100'"
          :aria-label="pageLabel(i)"
          @click="goToPage(i)"
        >
          <AlbumPage
            v-if="catalog.layoutById.get(p.layoutId)"
            :layout="catalog.layoutById.get(p.layoutId)!"
            :page-style="template.style"
            :slots="p.slots"
            :photos="photoMap"
            thumb
            class="pointer-events-none rounded-sm shadow"
          />
        </button>
      </div>
    </div>

    <p class="text-xs text-stone-500">
      This is a preview. Nothing is saved.
      <template v-if="source === 'sample'">Sample photos by Unsplash photographers, via Lorem Picsum.</template>
      <template v-else>Laid out exactly as your album would be.</template>
    </p>
  </div>
</template>

<style scoped>
.spread {
  animation: fade-in 180ms ease-out;
  transition: opacity 150ms;
}
@keyframes fade-in {
  from {
    opacity: 0.4;
    transform: translateY(4px);
  }
}
</style>
