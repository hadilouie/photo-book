<script setup lang="ts">
import { computed } from 'vue';
import { fillLayout, seededShuffle, type AlbumTemplate, type SlotContent } from '@photo-book/shared';
import { useCatalogStore } from '@/stores/catalog';
import AlbumPage from './AlbumPage.vue';

/**
 * Cover + first inner page of a template, filled with sample photos
 * (a stable selection per template). Falls back to coloured placeholders
 * if no samples are available.
 */
const props = defineProps<{ template: AlbumTemplate }>();
const catalog = useCatalogStore();

const cover = computed(() => catalog.layoutById.get(props.template.coverLayout));
const inner = computed(() => catalog.layoutById.get(props.template.innerLayouts[0]));
const hasSamples = computed(() => catalog.samples.length > 0);

const filled = computed(() => {
  const pool = seededShuffle(catalog.samples, props.template.id);
  const coverFill = cover.value ? fillLayout(cover.value, pool) : { slots: {}, rest: pool };
  const innerFill = inner.value ? fillLayout(inner.value, coverFill.rest) : { slots: {}, rest: [] };
  const coverSlots: Record<string, SlotContent> = { ...coverFill.slots };
  for (const slot of cover.value?.slots ?? []) {
    if (slot.role === 'title') coverSlots[slot.id] = { text: props.template.name };
    if (slot.role === 'subtitle') coverSlots[slot.id] = { text: 'Summer 2026' };
  }
  return { cover: coverSlots, inner: innerFill.slots };
});
</script>

<template>
  <div class="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-200/70 p-1.5">
    <AlbumPage
      v-if="cover"
      :layout="cover"
      :page-style="template.style"
      :slots="filled.cover"
      :photos="catalog.sampleById"
      :palette="template.palette"
      :placeholder="!hasSamples"
      thumb
      class="rounded-sm shadow"
    />
    <AlbumPage
      v-if="inner"
      :layout="inner"
      :page-style="template.style"
      :slots="filled.inner"
      :photos="catalog.sampleById"
      :palette="template.palette"
      :placeholder="!hasSamples"
      thumb
      class="rounded-sm shadow"
    />
  </div>
</template>
