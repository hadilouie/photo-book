<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { MOODS, OCCASIONS } from '@photo-book/shared';
import { errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';
import TemplatePreview from '@/components/TemplatePreview.vue';

const catalog = useCatalogStore();
const error = ref<string | null>(null);
const occasion = ref<string | null>(null);
const mood = ref<string | null>(null);

onMounted(() => catalog.load().catch((e) => (error.value = errorMessage(e))));

const filtered = computed(() =>
  catalog.templates.filter(
    (t) => (!occasion.value || t.occasions.includes(occasion.value)) && (!mood.value || t.moods.includes(mood.value)),
  ),
);
const toggleOccasion = (v: string) => (occasion.value = occasion.value === v ? null : v);
const toggleMood = (v: string) => (mood.value = mood.value === v ? null : v);
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <h1 class="text-2xl font-bold text-stone-900">Templates</h1>
    <p class="text-sm text-stone-500">{{ catalog.templates.length }} album designs</p>

    <div class="mt-6 space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="w-20 text-sm font-medium text-stone-500">Occasion</span>
        <button
          v-for="o in OCCASIONS"
          :key="o.id"
          :class="occasion === o.id ? 'chip-active' : 'chip'"
          @click="toggleOccasion(o.id)"
        >
          {{ o.label }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="w-20 text-sm font-medium text-stone-500">Style</span>
        <button v-for="m in MOODS" :key="m.id" :class="mood === m.id ? 'chip-active' : 'chip'" @click="toggleMood(m.id)">
          {{ m.label }}
        </button>
      </div>
    </div>

    <p v-if="error" class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <article v-for="t in filtered" :key="t.id" class="card flex flex-col p-4">
        <RouterLink :to="`/templates/${t.id}`" class="group relative block" :aria-label="`Preview ${t.name}`">
          <TemplatePreview :template="t" />
          <span
            class="absolute inset-0 flex items-center justify-center rounded-xl bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100 group-focus-visible:bg-black/25 group-focus-visible:opacity-100"
          >
            <span class="rounded-full bg-white px-4 py-2 text-sm font-semibold text-stone-900 shadow">Preview album</span>
          </span>
        </RouterLink>
        <h2 class="mt-4 font-semibold text-stone-900">{{ t.name }}</h2>
        <p class="mt-1 flex-1 text-sm text-stone-600">{{ t.description }}</p>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <span v-for="tag in [...t.occasions, ...t.moods]" :key="tag" class="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
            {{ tag }}
          </span>
        </div>
        <div class="mt-4 grid grid-cols-2 gap-2">
          <RouterLink :to="`/templates/${t.id}`" class="btn-secondary">Preview</RouterLink>
          <RouterLink :to="{ path: '/create', query: { template: t.id } }" class="btn-primary">Use template</RouterLink>
        </div>
      </article>
    </div>
    <p v-if="catalog.templates.length && !filtered.length" class="mt-8 text-center text-stone-500">
      No templates match these filters yet.
    </p>
  </div>
</template>
