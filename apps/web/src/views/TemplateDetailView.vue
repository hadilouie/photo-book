<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { MOODS, OCCASIONS } from '@photo-book/shared';
import { errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';
import { usePhotosStore } from '@/stores/photos';
import TemplateAlbumPreview from '@/components/TemplateAlbumPreview.vue';
import TemplatePreview from '@/components/TemplatePreview.vue';

const props = defineProps<{ id: string }>();
const route = useRoute();
const catalog = useCatalogStore();
const photos = usePhotosStore();
const ready = ref(false);
const error = ref<string | null>(null);

onMounted(async () => {
  try {
    // The photo count decides whether "My photos" is available; a failure there is not fatal.
    await Promise.all([catalog.load(), photos.load().catch(() => {})]);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    ready.value = true;
  }
});

const template = computed(() => catalog.templateById.get(props.id));
const initialSource = computed(() => (route.query.source === 'mine' ? 'mine' : 'sample'));
const label = (list: readonly { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? id;

/** Templates sharing occasions and moods with this one. */
const similar = computed(() => {
  const t = template.value;
  if (!t) return [];
  return catalog.templates
    .filter((o) => o.id !== t.id)
    .map((o) => ({
      o,
      score: o.occasions.filter((x) => t.occasions.includes(x)).length * 2 + o.moods.filter((x) => t.moods.includes(x)).length,
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.o.name.localeCompare(b.o.name))
    .slice(0, 4)
    .map((x) => x.o);
});
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <RouterLink to="/templates" class="text-sm font-medium text-stone-500 hover:text-rose-700">← All templates</RouterLink>

    <p v-if="error" class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>
    <p v-else-if="ready && !template" class="mt-10 text-center text-stone-500">
      This template doesn't exist.
      <RouterLink to="/templates" class="text-rose-700 underline">Browse all templates</RouterLink>
    </p>

    <template v-if="template">
      <div class="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div class="max-w-2xl">
          <h1 class="text-3xl font-bold text-stone-900">{{ template.name }}</h1>
          <p class="mt-2 text-stone-600">{{ template.description }}</p>
          <div class="mt-3 flex flex-wrap gap-1.5 text-xs">
            <span v-for="o in template.occasions" :key="o" class="rounded-full bg-rose-50 px-2.5 py-1 font-medium text-rose-700">
              {{ label(OCCASIONS, o) }}
            </span>
            <span v-for="m in template.moods" :key="m" class="rounded-full bg-stone-200/80 px-2.5 py-1 font-medium text-stone-700">
              {{ label(MOODS, m) }}
            </span>
            <span v-for="tag in template.tags" :key="tag" class="rounded-full border border-stone-200 px-2.5 py-1 text-stone-500">
              {{ tag }}
            </span>
          </div>
          <p class="mt-3 text-sm text-stone-500">
            Best for {{ template.minPhotos }}–{{ template.maxPhotos }} photos ·
            {{ template.innerLayouts.length + 1 }} page designs
          </p>
        </div>
        <RouterLink :to="{ path: '/create', query: { template: template.id } }" class="btn-primary px-6 py-3 text-base">
          Use this template
        </RouterLink>
      </div>

      <div class="mt-6">
        <TemplateAlbumPreview
          v-if="ready"
          :template-id="template.id"
          :initial-source="initialSource"
          :own-photo-count="photos.photos.length"
        />
      </div>

      <section v-if="similar.length" class="mt-14">
        <h2 class="text-lg font-semibold text-stone-900">Similar templates</h2>
        <div class="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <RouterLink v-for="s in similar" :key="s.id" :to="`/templates/${s.id}`" class="group block">
            <TemplatePreview :template="s" class="transition group-hover:ring-2 group-hover:ring-rose-400" />
            <p class="mt-2 text-sm font-medium text-stone-800 group-hover:text-rose-700">{{ s.name }}</p>
          </RouterLink>
        </div>
      </section>
    </template>
  </div>
</template>
