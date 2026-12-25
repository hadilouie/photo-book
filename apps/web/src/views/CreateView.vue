<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MOODS, OCCASIONS, type AlbumTemplate, type RecommendationDto } from '@photo-book/shared';
import { api, errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';
import { usePhotosStore } from '@/stores/photos';
import PhotoUploader from '@/components/PhotoUploader.vue';
import TemplateAlbumPreview from '@/components/TemplateAlbumPreview.vue';
import TemplatePreview from '@/components/TemplatePreview.vue';

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const photos = usePhotosStore();

const step = ref<1 | 2 | 3>(1);
const selected = ref(new Set<string>());
const occasion = ref<string | null>(null);
const mood = ref<string | null>(null);
const title = ref('');
const recommendations = ref<RecommendationDto[]>([]);
const showAll = ref(false);
const loading = ref(false);
const creatingId = ref<string | null>(null);
const error = ref<string | null>(null);

const pickedTemplateId = computed(() => (typeof route.query.template === 'string' ? route.query.template : null));

onMounted(async () => {
  try {
    await Promise.all([catalog.load(), photos.load()]);
    selected.value = new Set(photos.photos.map((p) => p.id));
  } catch (e) {
    error.value = errorMessage(e);
  }
});
// Newly uploaded photos are included by default.
const stop = photos.onUploaded((p) => selected.value.add(p.id));
onUnmounted(stop);

function toggle(id: string) {
  if (selected.value.has(id)) selected.value.delete(id);
  else selected.value.add(id);
}
const selectAll = () => (selected.value = new Set(photos.photos.map((p) => p.id)));
const selectNone = () => (selected.value = new Set());
const selectedIds = () => photos.photos.filter((p) => selected.value.has(p.id)).map((p) => p.id);

async function goToRecommendations() {
  step.value = 3;
  loading.value = true;
  error.value = null;
  try {
    recommendations.value = await api.recommend({
      occasion: occasion.value ?? undefined,
      mood: mood.value ?? undefined,
      photoIds: selectedIds(),
    });
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

interface Ranked {
  template: AlbumTemplate;
  rec: RecommendationDto;
}
const ranked = computed<Ranked[]>(() =>
  recommendations.value
    .map((rec) => ({ rec, template: catalog.templateById.get(rec.templateId)! }))
    .filter((r) => r.template),
);
const picked = computed(() => ranked.value.find((r) => r.template.id === pickedTemplateId.value));
const rest = computed(() => ranked.value.filter((r) => r.template.id !== pickedTemplateId.value));
const visible = computed(() => (showAll.value ? rest.value : rest.value.slice(0, 6)));

async function create(templateId: string) {
  creatingId.value = templateId;
  error.value = null;
  try {
    const album = await api.createAlbum({
      templateId,
      title: title.value.trim() || undefined,
      photoIds: selectedIds(),
    });
    router.push(`/albums/${album.id}`);
  } catch (e) {
    error.value = errorMessage(e);
    creatingId.value = null;
  }
}

const stepLabels = ['Photos', 'Occasion', 'Template'];

// Preview dialog: shows a template with the photos selected in step 1, without leaving the wizard.
const previewId = ref<string | null>(null);
const previewTemplate = computed(() => (previewId.value ? catalog.templateById.get(previewId.value) : undefined));
const previewPhotoIds = computed(() => selectedIds());
function onDialogKey(e: KeyboardEvent) {
  if (e.key === 'Escape') previewId.value = null;
}
watch(previewId, (id) => {
  document.body.style.overflow = id ? 'hidden' : '';
  if (id) window.addEventListener('keydown', onDialogKey);
  else window.removeEventListener('keydown', onDialogKey);
});
onUnmounted(() => {
  document.body.style.overflow = '';
  window.removeEventListener('keydown', onDialogKey);
});
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-8">
    <h1 class="text-2xl font-bold text-stone-900">Create an album</h1>

    <ol class="mt-4 flex gap-2 text-sm">
      <li
        v-for="(label, i) in stepLabels"
        :key="label"
        class="flex items-center gap-2 rounded-full px-3 py-1"
        :class="step === i + 1 ? 'bg-rose-600 text-white' : step > i + 1 ? 'bg-rose-100 text-rose-700' : 'bg-stone-200 text-stone-600'"
      >
        <span class="font-semibold">{{ i + 1 }}</span> {{ label }}
      </li>
    </ol>

    <p v-if="error" class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <!-- Step 1: photos -->
    <section v-if="step === 1" class="mt-6 space-y-6">
      <PhotoUploader />
      <div v-if="photos.photos.length">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm text-stone-600">
            <strong>{{ selected.size }}</strong> of {{ photos.photos.length }} photos selected for this album
          </p>
          <div class="flex gap-2">
            <button class="btn-ghost py-1" @click="selectAll">Select all</button>
            <button class="btn-ghost py-1" @click="selectNone">Select none</button>
          </div>
        </div>
        <div class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          <button
            v-for="p in photos.photos"
            :key="p.id"
            class="relative overflow-hidden rounded-lg ring-offset-2 transition"
            :class="selected.has(p.id) ? 'ring-3 ring-rose-500' : 'opacity-50 hover:opacity-80'"
            :aria-pressed="selected.has(p.id)"
            @click="toggle(p.id)"
          >
            <img :src="p.thumbUrl" alt="" class="aspect-square w-full object-cover" loading="lazy" />
            <span
              v-if="selected.has(p.id)"
              class="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-rose-600 text-xs text-white"
              >✓</span
            >
          </button>
        </div>
      </div>
      <div class="flex justify-end">
        <button class="btn-primary" :disabled="selected.size === 0 || photos.busy" @click="step = 2">
          {{ photos.busy ? 'Uploading…' : 'Next: the occasion' }}
        </button>
      </div>
    </section>

    <!-- Step 2: describe -->
    <section v-else-if="step === 2" class="mt-6 max-w-3xl space-y-6">
      <div>
        <label class="text-sm font-semibold text-stone-800" for="title">Album title</label>
        <input
          id="title"
          v-model="title"
          maxlength="120"
          placeholder="e.g. Our summer in Italy"
          class="mt-2 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 focus:border-rose-500 focus:ring-2 focus:ring-rose-200 focus:outline-none"
        />
      </div>
      <div>
        <p class="text-sm font-semibold text-stone-800">What is the occasion? <span class="font-normal text-stone-500">(optional)</span></p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="o in OCCASIONS"
            :key="o.id"
            :class="occasion === o.id ? 'chip-active' : 'chip'"
            @click="occasion = occasion === o.id ? null : o.id"
          >
            {{ o.label }}
          </button>
        </div>
      </div>
      <div>
        <p class="text-sm font-semibold text-stone-800">Which style do you like? <span class="font-normal text-stone-500">(optional)</span></p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="m in MOODS"
            :key="m.id"
            :class="mood === m.id ? 'chip-active' : 'chip'"
            @click="mood = mood === m.id ? null : m.id"
          >
            {{ m.label }}
          </button>
        </div>
      </div>
      <div class="flex justify-between">
        <button class="btn-secondary" @click="step = 1">Back</button>
        <button class="btn-primary" @click="goToRecommendations">Show recommended templates</button>
      </div>
    </section>

    <!-- Step 3: choose a template -->
    <section v-else class="mt-6">
      <div class="flex items-center justify-between">
        <p class="text-sm text-stone-600">Best matches for your {{ selected.size }} photos</p>
        <button class="btn-secondary" @click="step = 2">Back</button>
      </div>
      <p v-if="loading" class="mt-8 text-center text-stone-500">Finding the best templates…</p>
      <template v-else>
        <div v-if="picked" class="mt-6">
          <h2 class="mb-3 text-sm font-semibold tracking-wide text-stone-500 uppercase">Your pick</h2>
          <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <article class="card flex flex-col p-4 ring-2 ring-rose-500">
              <TemplatePreview :template="picked.template" />
              <h3 class="mt-4 font-semibold text-stone-900">{{ picked.template.name }}</h3>
              <p class="mt-1 flex-1 text-sm text-stone-600">{{ picked.template.description }}</p>
              <div class="mt-4 grid grid-cols-2 gap-2">
                <button class="btn-secondary" @click="previewId = picked.template.id">Preview</button>
                <button class="btn-primary" :disabled="!!creatingId" @click="create(picked.template.id)">
                  {{ creatingId === picked.template.id ? 'Creating…' : 'Create album' }}
                </button>
              </div>
            </article>
          </div>
          <h2 class="mt-10 mb-3 text-sm font-semibold tracking-wide text-stone-500 uppercase">Also recommended</h2>
        </div>

        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" :class="{ 'mt-6': !picked }">
          <article v-for="(r, i) in visible" :key="r.template.id" class="card flex flex-col p-4">
            <TemplatePreview :template="r.template" />
            <div class="mt-4 flex items-center gap-2">
              <h3 class="font-semibold text-stone-900">{{ r.template.name }}</h3>
              <span v-if="i === 0 && !picked" class="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">Best match</span>
            </div>
            <ul class="mt-2 flex-1 space-y-1 text-sm text-stone-600">
              <li v-for="reason in r.rec.reasons" :key="reason" class="flex gap-1.5">
                <span class="text-emerald-600">✓</span>{{ reason }}
              </li>
              <li v-if="!r.rec.reasons.length" class="text-stone-500">{{ r.template.description }}</li>
            </ul>
            <div class="mt-4 grid grid-cols-2 gap-2">
              <button class="btn-secondary" @click="previewId = r.template.id">Preview</button>
              <button class="btn-primary" :disabled="!!creatingId" @click="create(r.template.id)">
                {{ creatingId === r.template.id ? 'Creating…' : 'Use template' }}
              </button>
            </div>
          </article>
        </div>
        <div v-if="!showAll && rest.length > 6" class="mt-8 text-center">
          <button class="btn-secondary" @click="showAll = true">Show all {{ ranked.length }} templates</button>
        </div>
      </template>
    </section>

    <!-- Template preview dialog -->
    <div
      v-if="previewTemplate"
      class="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      :aria-label="`Preview of ${previewTemplate.name}`"
      @click.self="previewId = null"
    >
      <div class="mx-auto max-w-6xl rounded-2xl bg-stone-50 p-4 shadow-2xl sm:p-6">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-stone-900">{{ previewTemplate.name }}</h2>
            <p class="text-sm text-stone-600">{{ previewTemplate.description }}</p>
          </div>
          <div class="flex gap-2">
            <button class="btn-secondary" @click="previewId = null">Close</button>
            <button class="btn-primary" :disabled="!!creatingId" @click="create(previewTemplate.id)">
              {{ creatingId === previewTemplate.id ? 'Creating…' : 'Use this template' }}
            </button>
          </div>
        </div>
        <TemplateAlbumPreview
          :template-id="previewTemplate.id"
          initial-source="mine"
          :photo-ids="previewPhotoIds"
          :own-photo-count="previewPhotoIds.length"
        />
      </div>
    </div>
  </div>
</template>
