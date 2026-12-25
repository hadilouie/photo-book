<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import {
  photoSlots,
  resolveFit,
  type AlbumDto,
  type AlbumPageDto,
  type PageLayout,
  type PhotoFit,
  type SlotContent,
} from '@photo-book/shared';
import { api, errorMessage } from '@/api/client';
import { useCatalogStore } from '@/stores/catalog';
import { usePhotosStore } from '@/stores/photos';
import AlbumPage from '@/components/AlbumPage.vue';

const props = defineProps<{ id: string }>();
const catalog = useCatalogStore();
const photosStore = usePhotosStore();

const album = ref<AlbumDto | null>(null);
const error = ref<string | null>(null);
const current = ref(0);
const editing = ref(false);
const selectedSlot = ref<string | null>(null);
const saveState = ref<'saved' | 'pending' | 'saving' | 'error'>('saved');
const showUnusedOnly = ref(false);

// ---------- Loading ----------

async function load() {
  error.value = null;
  try {
    const [a] = await Promise.all([api.getAlbum(props.id), catalog.load(), photosStore.load(true)]);
    album.value = a;
    current.value = 0;
    resetHistory();
  } catch (e) {
    error.value = errorMessage(e);
  }
}
onMounted(load);
watch(() => props.id, load);

const template = computed(() => (album.value ? catalog.templateById.get(album.value.templateId) : undefined));
const page = computed<AlbumPageDto | undefined>(() => album.value?.pages[current.value]);
const layoutOf = (p: AlbumPageDto) => catalog.layoutById.get(p.layoutId);
const layout = computed(() => (page.value ? layoutOf(page.value) : undefined));
const templateLayouts = computed<PageLayout[]>(() => {
  const t = template.value;
  if (!t) return [];
  return [t.coverLayout, ...t.innerLayouts].map((id) => catalog.layoutById.get(id)).filter((l): l is PageLayout => !!l);
});
const usedPhotoIds = computed(() => {
  const ids = new Set<string>();
  for (const p of album.value?.pages ?? []) for (const s of Object.values(p.slots)) if (s.photoId) ids.add(s.photoId);
  return ids;
});
const trayPhotos = computed(() =>
  showUnusedOnly.value ? photosStore.photos.filter((p) => !usedPhotoIds.value.has(p.id)) : photosStore.photos,
);
const selectedContent = computed<SlotContent | undefined>(() =>
  selectedSlot.value && page.value ? page.value.slots[selectedSlot.value] : undefined,
);

// ---------- Undo / redo + auto-save ----------

const undoStack: string[] = [];
const redoStack: string[] = [];
const canUndo = ref(false);
const canRedo = ref(false);

const snapshot = () => JSON.stringify({ title: album.value!.title, pages: album.value!.pages });
function syncFlags() {
  canUndo.value = undoStack.length > 0;
  canRedo.value = redoStack.length > 0;
}
function resetHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  syncFlags();
}
function restore(state: string) {
  const s = JSON.parse(state);
  album.value!.title = s.title;
  album.value!.pages = s.pages;
  current.value = Math.min(current.value, s.pages.length - 1);
  selectedSlot.value = null;
}

/** Records the current state for undo, applies a change, and schedules a save. */
function mutate(change: (a: AlbumDto) => void) {
  if (!album.value) return;
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  change(album.value);
  syncFlags();
  scheduleSave();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop()!);
  syncFlags();
  scheduleSave();
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop()!);
  syncFlags();
  scheduleSave();
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let inFlight: Promise<void> | null = null;
function scheduleSave() {
  saveState.value = 'pending';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 700);
}
async function save() {
  clearTimeout(saveTimer);
  if (!album.value) return;
  if (inFlight) await inFlight; // keep saves in order
  const a = album.value;
  saveState.value = 'saving';
  inFlight = api
    .updateAlbum(a.id, { title: a.title, pages: a.pages.map((p) => ({ layoutId: p.layoutId, slots: p.slots })) })
    .then(() => {
      if (saveState.value === 'saving') saveState.value = 'saved';
    })
    .catch(() => {
      saveState.value = 'error';
    })
    .finally(() => {
      inFlight = null;
    });
  await inFlight;
}

const beforeUnload = (e: BeforeUnloadEvent) => {
  if (saveState.value !== 'saved') e.preventDefault();
};
onMounted(() => window.addEventListener('beforeunload', beforeUnload));
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload));
onBeforeRouteLeave(async () => {
  if (saveState.value === 'pending' || saveState.value === 'saving') await save();
});

// ---------- Navigation ----------

function go(index: number) {
  if (!album.value) return;
  current.value = Math.max(0, Math.min(album.value.pages.length - 1, index));
  selectedSlot.value = null;
}

function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement;
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
  if (e.key === 'ArrowRight') go(current.value + 1);
  else if (e.key === 'ArrowLeft') go(current.value - 1);
  else if (editing.value && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (editing.value && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.key === 'Escape') selectedSlot.value = null;
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

// ---------- Editing ----------

const isPhotoSlot = (slotId: string) => layout.value?.slots.find((s) => s.id === slotId)?.kind === 'photo';

function onSlotClick(slotId: string) {
  if (!editing.value || !isPhotoSlot(slotId)) return;
  const from = selectedSlot.value;
  if (!from) selectedSlot.value = slotId;
  else if (from === slotId) selectedSlot.value = null;
  else {
    // Swap the two slots' photos (and crops).
    mutate((a) => {
      const slots = a.pages[current.value].slots;
      const tmp = slots[from] ?? { photoId: null };
      slots[from] = slots[slotId] ?? { photoId: null };
      slots[slotId] = tmp;
    });
    selectedSlot.value = null;
  }
}

/** Puts a photo from the tray into the selected slot. If it is used elsewhere, the two swap places. */
function placePhoto(photoId: string) {
  const target = selectedSlot.value;
  if (!target || !album.value) return;
  mutate((a) => {
    const targetSlots = a.pages[current.value].slots;
    const previous = targetSlots[target]?.photoId ?? null;
    for (const p of a.pages) {
      for (const [id, content] of Object.entries(p.slots)) {
        if (content.photoId === photoId && !(p === a.pages[current.value] && id === target)) {
          p.slots[id] = { photoId: previous };
        }
      }
    }
    targetSlots[target] = { photoId };
  });
}

function clearSlot() {
  const target = selectedSlot.value;
  if (!target) return;
  mutate((a) => {
    a.pages[current.value].slots[target] = { photoId: null };
  });
}

function onTextChange(slotId: string, text: string) {
  mutate((a) => {
    a.pages[current.value].slots[slotId] = { text };
  });
}

let cropSnapshotTaken = false;
function beginCrop() {
  if (cropSnapshotTaken || !album.value) return;
  undoStack.push(snapshot());
  redoStack.length = 0;
  syncFlags();
  cropSnapshotTaken = true;
}
function endCrop() {
  cropSnapshotTaken = false;
}
function setCrop(key: 'x' | 'y' | 'zoom', value: number) {
  const target = selectedSlot.value;
  if (!target || !page.value) return;
  beginCrop();
  const content = page.value.slots[target];
  content.crop = { ...(content.crop ?? { x: 50, y: 50, zoom: 1 }), [key]: value };
  scheduleSave();
}
const crop = computed(() => selectedContent.value?.crop ?? { x: 50, y: 50, zoom: 1 });

const selectedFit = computed<PhotoFit | null>(() => {
  const slot = layout.value?.slots.find((s) => s.id === selectedSlot.value);
  if (!slot || !template.value) return null;
  return resolveFit(selectedContent.value, slot, template.value.style);
});

function setFit(fit: PhotoFit) {
  const target = selectedSlot.value;
  if (!target || selectedFit.value === fit) return;
  mutate((a) => {
    const content = a.pages[current.value].slots[target];
    content.fit = fit;
  });
}

function changeLayout(layoutId: string) {
  const next = catalog.layoutById.get(layoutId);
  if (!next || !page.value || !layout.value) return;
  const oldLayout = layout.value;
  mutate((a) => {
    const old = a.pages[current.value];
    const photosInOrder = photoSlots(oldLayout)
      .map((s) => old.slots[s.id])
      .filter((c) => c?.photoId);
    const textByRole = new Map(
      oldLayout.slots.filter((s) => s.kind === 'text').map((s) => [s.role ?? 'caption', old.slots[s.id]?.text ?? '']),
    );
    const slots: Record<string, SlotContent> = {};
    let i = 0;
    for (const s of next.slots) {
      if (s.kind === 'photo') slots[s.id] = photosInOrder[i++] ?? { photoId: null };
      else slots[s.id] = { text: textByRole.get(s.role ?? 'caption') ?? '' };
    }
    a.pages[current.value] = { ...old, layoutId: next.id, slots };
  });
  selectedSlot.value = null;
}

function emptySlots(l: PageLayout): Record<string, SlotContent> {
  return Object.fromEntries(l.slots.map((s) => [s.id, s.kind === 'photo' ? { photoId: null } : { text: '' }]));
}

function addPage() {
  const t = template.value;
  const l = t && catalog.layoutById.get(t.innerLayouts[0]);
  if (!l) return;
  mutate((a) => {
    a.pages.splice(current.value + 1, 0, {
      id: crypto.randomUUID(),
      position: 0,
      layoutId: l.id,
      slots: emptySlots(l),
    });
  });
  go(current.value + 1);
}

function deletePage() {
  if (!album.value || album.value.pages.length <= 1) return;
  mutate((a) => {
    a.pages.splice(current.value, 1);
  });
  go(Math.min(current.value, album.value.pages.length - 1));
}

function movePage(delta: -1 | 1) {
  const to = current.value + delta;
  if (!album.value || to < 0 || to >= album.value.pages.length) return;
  mutate((a) => {
    const [p] = a.pages.splice(current.value, 1);
    a.pages.splice(to, 0, p);
  });
  current.value = to;
}

function renameAlbum(e: Event) {
  const value = (e.target as HTMLInputElement).value.trim();
  if (!value || !album.value || value === album.value.title) return;
  mutate((a) => {
    a.title = value;
  });
}

async function relayout() {
  if (!album.value || !confirm('Re-arrange all pages automatically? Your manual changes will be replaced.')) return;
  try {
    await save();
    album.value = await api.relayoutAlbum(album.value.id);
    current.value = 0;
    selectedSlot.value = null;
    resetHistory();
  } catch (e) {
    error.value = errorMessage(e);
  }
}

const saveLabel = computed(
  () => ({ saved: 'All changes saved', pending: 'Unsaved changes…', saving: 'Saving…', error: 'Save failed — retrying on next change' })[saveState.value],
);
</script>

<template>
  <div class="mx-auto max-w-7xl px-4 py-6">
    <p v-if="error" class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p>

    <template v-if="album && template && page && layout">
      <!-- Toolbar -->
      <div class="flex flex-wrap items-center gap-3">
        <input
          :value="album.title"
          maxlength="120"
          aria-label="Album title"
          class="min-w-[14rem] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-2xl font-bold text-stone-900 hover:border-stone-300 focus:border-rose-500 focus:outline-none"
          @change="renameAlbum"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <span class="text-xs" :class="saveState === 'error' ? 'text-rose-600' : 'text-stone-400'">{{ saveLabel }}</span>
        <button v-if="saveState === 'error'" class="btn-secondary py-1" @click="save">Retry save</button>
        <button :class="editing ? 'btn-primary' : 'btn-secondary'" @click="editing = !editing; selectedSlot = null">
          {{ editing ? 'Done editing' : 'Edit album' }}
        </button>
      </div>
      <p class="mt-1 px-2 text-sm text-stone-500">{{ template.name }} · {{ album.pages.length }} pages</p>

      <div class="mt-4 grid gap-6" :class="editing ? 'lg:grid-cols-[1fr_320px]' : ''">
        <!-- Page viewer -->
        <div class="min-w-0">
          <div class="flex items-center gap-2 sm:gap-4">
            <button
              class="btn-ghost shrink-0 rounded-full p-2"
              :disabled="current === 0"
              aria-label="Previous page"
              @click="go(current - 1)"
            >
              <svg class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M15 19l-7-7 7-7" /></svg>
            </button>
            <div class="mx-auto w-full max-w-[640px] min-w-0">
              <AlbumPage
                :layout="layout"
                :page-style="template.style"
                :slots="page.slots"
                :photos="photosStore.byId"
                :editable="editing"
                :selected-slot-id="selectedSlot"
                class="rounded shadow-xl ring-1 ring-black/5"
                @slot-click="onSlotClick"
                @text-change="onTextChange"
              />
              <p class="mt-2 text-center text-sm text-stone-500">
                {{ current === 0 ? 'Cover' : `Page ${current}` }} · {{ current + 1 }} / {{ album.pages.length }}
              </p>
            </div>
            <button
              class="btn-ghost shrink-0 rounded-full p-2"
              :disabled="current === album.pages.length - 1"
              aria-label="Next page"
              @click="go(current + 1)"
            >
              <svg class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>

          <!-- Page strip -->
          <div class="mt-6 flex gap-3 overflow-x-auto pb-3">
            <button
              v-for="(p, i) in album.pages"
              :key="p.id"
              class="w-20 shrink-0 rounded transition sm:w-24"
              :class="i === current ? 'ring-3 ring-rose-500 ring-offset-2' : 'opacity-70 hover:opacity-100'"
              :aria-label="i === 0 ? 'Cover' : `Page ${i}`"
              @click="go(i)"
            >
              <AlbumPage
                v-if="layoutOf(p)"
                :layout="layoutOf(p)!"
                :page-style="template.style"
                :slots="p.slots"
                :photos="photosStore.byId"
                thumb
                class="pointer-events-none rounded-sm shadow"
              />
            </button>
          </div>
        </div>

        <!-- Editor panel -->
        <aside v-if="editing" class="space-y-4">
          <div class="card space-y-3 p-4">
            <div class="flex gap-2">
              <button class="btn-secondary flex-1 py-1.5" :disabled="!canUndo" @click="undo">Undo</button>
              <button class="btn-secondary flex-1 py-1.5" :disabled="!canRedo" @click="redo">Redo</button>
            </div>
            <label class="block text-sm font-medium text-stone-700">
              Page layout
              <select
                :value="page.layoutId"
                class="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
                @change="changeLayout(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="l in templateLayouts" :key="l.id" :value="l.id">{{ l.name }}</option>
              </select>
            </label>
            <div class="grid grid-cols-2 gap-2">
              <button class="btn-secondary py-1.5" :disabled="current === 0" @click="movePage(-1)">← Move</button>
              <button class="btn-secondary py-1.5" :disabled="current === album.pages.length - 1" @click="movePage(1)">Move →</button>
              <button class="btn-secondary py-1.5" @click="addPage">Add page</button>
              <button class="btn-secondary py-1.5" :disabled="album.pages.length <= 1" @click="deletePage">Delete page</button>
            </div>
            <button class="btn-ghost w-full py-1.5" @click="relayout">Re-arrange automatically</button>
          </div>

          <div v-if="selectedSlot && selectedContent?.photoId" class="card space-y-3 p-4">
            <p class="text-sm font-semibold text-stone-800">Photo</p>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1" role="radiogroup" aria-label="Photo fit">
              <button
                v-for="opt in [
                  { value: 'fit', label: 'Show whole photo' },
                  { value: 'fill', label: 'Fill frame' },
                ] as const"
                :key="opt.value"
                role="radio"
                :aria-checked="selectedFit === opt.value"
                class="rounded-md px-2 py-1.5 text-xs font-semibold transition"
                :class="selectedFit === opt.value ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'"
                @click="setFit(opt.value)"
              >
                {{ opt.label }}
              </button>
            </div>
            <p v-if="selectedFit === 'fit'" class="text-xs text-stone-500">
              The frame follows the photo's shape, so nothing is cut off.
            </p>
            <template v-else>
            <p class="text-xs text-stone-500">The photo fills the frame. Adjust what is cropped:</p>
            <label class="block text-xs text-stone-600">
              Zoom
              <input type="range" min="1" max="3" step="0.05" :value="crop.zoom" class="w-full accent-rose-600"
                @input="setCrop('zoom', +($event.target as HTMLInputElement).value)" @change="endCrop" />
            </label>
            <label class="block text-xs text-stone-600">
              Horizontal
              <input type="range" min="0" max="100" :value="crop.x" class="w-full accent-rose-600"
                @input="setCrop('x', +($event.target as HTMLInputElement).value)" @change="endCrop" />
            </label>
            <label class="block text-xs text-stone-600">
              Vertical
              <input type="range" min="0" max="100" :value="crop.y" class="w-full accent-rose-600"
                @input="setCrop('y', +($event.target as HTMLInputElement).value)" @change="endCrop" />
            </label>
            </template>
            <button class="btn-ghost w-full py-1.5 text-rose-700" @click="clearSlot">Remove photo from slot</button>
          </div>

          <div class="card p-4">
            <div class="flex items-center justify-between">
              <p class="text-sm font-semibold text-stone-800">Your photos</p>
              <label class="flex items-center gap-1.5 text-xs text-stone-600">
                <input v-model="showUnusedOnly" type="checkbox" class="accent-rose-600" /> Unused only
              </label>
            </div>
            <p class="mt-1 text-xs text-stone-500">
              {{
                selectedSlot
                  ? 'Click a photo to put it in the selected slot.'
                  : 'Click a slot on the page to select it. Click a second slot to swap them. Click text to edit it.'
              }}
            </p>
            <div class="mt-3 grid max-h-80 grid-cols-4 gap-1.5 overflow-y-auto">
              <button
                v-for="p in trayPhotos"
                :key="p.id"
                class="relative overflow-hidden rounded"
                :class="selectedSlot ? 'hover:ring-2 hover:ring-rose-500' : 'cursor-default'"
                :disabled="!selectedSlot"
                @click="placePhoto(p.id)"
              >
                <img :src="p.thumbUrl" alt="" class="aspect-square w-full object-cover" loading="lazy" />
                <span v-if="usedPhotoIds.has(p.id)" class="absolute right-0.5 bottom-0.5 size-2 rounded-full bg-emerald-500 ring-1 ring-white" title="In album" />
              </button>
            </div>
            <p v-if="!trayPhotos.length" class="mt-2 text-xs text-stone-500">No photos to show.</p>
          </div>
        </aside>
      </div>
    </template>
    <p v-else-if="!error" class="py-20 text-center text-stone-500">Loading album…</p>
  </div>
</template>
