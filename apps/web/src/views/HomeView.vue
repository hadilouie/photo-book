<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { useCatalogStore } from '@/stores/catalog';
import TemplatePreview from '@/components/TemplatePreview.vue';

const catalog = useCatalogStore();
onMounted(() => catalog.load().catch(() => {}));
const featured = computed(() => catalog.templates.slice(0, 4));

const steps = [
  { n: 1, title: 'Upload your photos', text: 'Drop in photos from your phone or computer. They stay private.' },
  { n: 2, title: 'Tell us the occasion', text: 'Wedding, trip, birthday… we recommend templates that fit.' },
  { n: 3, title: 'Get your album', text: 'We lay out every page for you. Swap, crop and caption as you like.' },
];
</script>

<template>
  <section class="mx-auto max-w-6xl px-4 pt-14 pb-10 sm:pt-20">
    <div class="grid items-center gap-10 lg:grid-cols-2">
      <div>
        <h1 class="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl">
          Your photos, beautifully arranged in minutes.
        </h1>
        <p class="mt-4 max-w-xl text-lg text-stone-600">
          Upload your pictures, choose a theme, and Photo Book lays out a complete album for you.
        </p>
        <div class="mt-8 flex flex-wrap gap-3">
          <RouterLink to="/create" class="btn-primary px-6 py-3 text-base">Start your album</RouterLink>
          <RouterLink to="/templates" class="btn-secondary px-6 py-3 text-base">Browse templates</RouterLink>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <RouterLink v-for="t in featured" :key="t.id" :to="`/templates/${t.id}`" class="block transition hover:scale-[1.02]" :aria-label="`Preview ${t.name}`">
          <TemplatePreview :template="t" />
        </RouterLink>
      </div>
    </div>
  </section>

  <section class="mx-auto max-w-6xl px-4 py-12">
    <h2 class="text-2xl font-bold text-stone-900">How it works</h2>
    <div class="mt-6 grid gap-4 sm:grid-cols-3">
      <div v-for="s in steps" :key="s.n" class="card p-5">
        <div class="flex size-8 items-center justify-center rounded-full bg-rose-100 font-bold text-rose-700">{{ s.n }}</div>
        <h3 class="mt-3 font-semibold text-stone-900">{{ s.title }}</h3>
        <p class="mt-1 text-sm text-stone-600">{{ s.text }}</p>
      </div>
    </div>
  </section>
</template>
