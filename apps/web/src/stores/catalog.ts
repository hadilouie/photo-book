import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { AlbumTemplate, PageLayout, SamplePhotoDto } from '@photo-book/shared';
import { api } from '@/api/client';

export const useCatalogStore = defineStore('catalog', () => {
  const templates = ref<AlbumTemplate[]>([]);
  const layouts = ref<PageLayout[]>([]);
  /** Bundled photos used to preview templates. */
  const samples = ref<SamplePhotoDto[]>([]);
  let loading: Promise<void> | null = null;

  const templateById = computed(() => new Map(templates.value.map((t) => [t.id, t])));
  const layoutById = computed(() => new Map(layouts.value.map((l) => [l.id, l])));
  const sampleById = computed(() => new Map(samples.value.map((p) => [p.id, p])));

  function load(): Promise<void> {
    loading ??= Promise.all([api.listTemplates(), api.listLayouts(), api.listSamples()])
      .then(([t, l, s]) => {
        templates.value = t;
        layouts.value = l;
        samples.value = s;
      })
      .catch((e) => {
        loading = null;
        throw e;
      });
    return loading;
  }

  return { templates, layouts, samples, templateById, layoutById, sampleById, load };
});
