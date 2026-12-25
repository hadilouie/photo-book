<script setup lang="ts">
import { computed, ref } from 'vue';
import { ACCEPTED_TYPES, usePhotosStore } from '@/stores/photos';

const store = usePhotosStore();
const consent = ref(false);
const dragging = ref(false);
const input = ref<HTMLInputElement>();

const visibleUploads = computed(() => store.uploads.slice().reverse());
const doneCount = computed(() => store.uploads.filter((u) => u.status === 'done').length);

function add(files: FileList | null | undefined) {
  if (!files?.length || !consent.value) return;
  store.enqueue([...files]);
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  add(e.dataTransfer?.files);
}

function pick() {
  if (consent.value) input.value?.click();
}
</script>

<template>
  <div class="space-y-4">
    <label class="flex items-start gap-3 rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-600">
      <input v-model="consent" type="checkbox" class="mt-0.5 size-4 accent-rose-600" />
      <span>
        I confirm I have the right to upload these photos and that the people shown agree to it.
        Your photos are private to this browser session unless you share an album.
      </span>
    </label>

    <div
      class="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition"
      :class="[
        consent ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
        dragging && consent ? 'border-rose-500 bg-rose-50' : 'border-stone-300 bg-white hover:border-rose-400',
      ]"
      role="button"
      tabindex="0"
      :aria-disabled="!consent"
      @click="pick"
      @keydown.enter.space.prevent="pick"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <svg class="size-10 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
        />
      </svg>
      <div>
        <p class="font-semibold text-stone-800">Drop photos here or click to choose</p>
        <p class="text-sm text-stone-500">JPEG, PNG or WebP, up to 20 MB each</p>
        <p v-if="!consent" class="mt-1 text-sm font-medium text-rose-600">Tick the box above to start uploading.</p>
      </div>
      <input
        ref="input"
        type="file"
        multiple
        :accept="ACCEPTED_TYPES.join(',')"
        class="hidden"
        @change="add(($event.target as HTMLInputElement).files); ($event.target as HTMLInputElement).value = ''"
      />
    </div>

    <div v-if="store.uploads.length" class="card divide-y divide-stone-100">
      <div class="flex items-center justify-between px-4 py-2 text-sm">
        <span class="text-stone-600">{{ doneCount }} of {{ store.uploads.length }} uploaded</span>
        <button v-if="!store.busy" class="btn-ghost py-1" @click="store.clearFinished()">Clear list</button>
      </div>
      <ul class="max-h-60 overflow-y-auto">
        <li v-for="u in visibleUploads" :key="u.id" class="flex items-center gap-3 px-4 py-2 text-sm">
          <span class="min-w-0 flex-1 truncate">{{ u.file.name }}</span>
          <template v-if="u.status === 'uploading' || u.status === 'queued'">
            <div class="h-1.5 w-28 overflow-hidden rounded-full bg-stone-200">
              <div class="h-full bg-rose-500 transition-all" :style="{ width: `${Math.round(u.progress * 100)}%` }" />
            </div>
          </template>
          <span v-else-if="u.status === 'done'" class="text-emerald-600">Done</span>
          <template v-else>
            <span class="max-w-[50%] truncate text-rose-600" :title="u.error ?? ''">{{ u.error }}</span>
            <button class="btn-ghost px-2 py-1" @click="store.retry(u.id)">Retry</button>
          </template>
        </li>
      </ul>
    </div>
  </div>
</template>
