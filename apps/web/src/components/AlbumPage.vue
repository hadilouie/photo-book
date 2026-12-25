<script setup lang="ts">
import { computed } from 'vue';
import { resolveFit, type LayoutSlot, type PageLayout, type PhotoDto, type SlotContent, type TemplateStyle } from '@photo-book/shared';

/**
 * Renders one square album page from a layout + template style.
 * All sizes use container-query units (cqw), so the page scales from
 * a tiny thumbnail to full size without changing its look.
 */
const props = withDefaults(
  defineProps<{
    layout: PageLayout;
    pageStyle: TemplateStyle;
    slots?: Record<string, SlotContent>;
    photos?: Map<string, PhotoDto>;
    /** Template preview: show coloured blocks instead of photos. */
    placeholder?: boolean;
    palette?: string[];
    editable?: boolean;
    selectedSlotId?: string | null;
    /** Use thumbnails (for small renders). */
    thumb?: boolean;
  }>(),
  { slots: () => ({}), photos: () => new Map(), palette: () => [], selectedSlotId: null },
);

const emit = defineEmits<{
  'slot-click': [slotId: string];
  'text-change': [slotId: string, text: string];
}>();

const s = computed(() => props.pageStyle);

const pageCss = computed(() => ({
  '--page-bg': s.value.pageBackground,
  '--accent': s.value.accentColor,
  '--text': s.value.textColor,
  background: s.value.pageBackground,
  color: s.value.textColor,
}));

function box(slot: LayoutSlot) {
  return { left: `${slot.x}%`, top: `${slot.y}%`, width: `${slot.w}%`, height: `${slot.h}%` };
}

/** Frame padding in cqw: [top, right, bottom, left]. */
const framePadding = computed<[number, number, number, number]>(() => {
  if (s.value.photoFrame === 'border') return [0.9, 0.9, 0.9, 0.9];
  if (s.value.photoFrame === 'polaroid') return [1, 1, 3.5, 1];
  return [0, 0, 0, 0];
});

const frameCss = computed(() => {
  const st = s.value;
  const [t, r, b, l] = framePadding.value;
  const css: Record<string, string> = { borderRadius: `${st.photoRadius}cqw`, padding: `${t}cqw ${r}cqw ${b}cqw ${l}cqw` };
  if (st.photoFrame === 'border' || st.photoFrame === 'polaroid') css.background = st.frameColor;
  if (st.photoFrame === 'line') Object.assign(css, { outline: `0.25cqw solid ${st.frameColor}`, outlineOffset: '0.6cqw' });
  if (st.photoShadow) css.boxShadow = '0 0.6cqw 1.8cqw rgb(0 0 0 / 0.18)';
  return css;
});

const isFill = (slot: LayoutSlot) => resolveFit(props.slots[slot.id], slot, s.value) === 'fill';

/**
 * Position of the frame inside its slot. In `fill` mode it covers the slot.
 * In `fit` mode it is shrunk to the photo's aspect ratio (padding included)
 * and centred, so the whole photo is shown. Pages are square and 100cqw wide,
 * so slot sizes in % equal sizes in cqw.
 */
function frameBox(slot: LayoutSlot) {
  const photo = photoFor(slot);
  if (!photo || isFill(slot)) return { left: '0', top: '0', width: '100%', height: '100%' };
  const [t, r, b, l] = framePadding.value;
  const ratio = photo.width / photo.height;
  const availW = slot.w - l - r;
  const availH = slot.h - t - b;
  let innerW = availW;
  let innerH = availW / ratio;
  if (innerH > availH) {
    innerH = availH;
    innerW = availH * ratio;
  }
  const outerW = innerW + l + r;
  const outerH = innerH + t + b;
  return {
    left: `${(slot.w - outerW) / 2}cqw`,
    top: `${(slot.h - outerH) / 2}cqw`,
    width: `${outerW}cqw`,
    height: `${outerH}cqw`,
  };
}

const innerRadius = computed(() => {
  const st = s.value;
  const r = st.photoFrame === 'border' ? Math.max(0, st.photoRadius - 0.6) : st.photoFrame === 'polaroid' ? 0 : st.photoRadius;
  return `${r}cqw`;
});

function photoFor(slot: LayoutSlot): PhotoDto | undefined {
  const id = props.slots[slot.id]?.photoId;
  return id ? props.photos.get(id) : undefined;
}

function imgCss(slot: LayoutSlot) {
  if (!isFill(slot)) return {};
  const crop = props.slots[slot.id]?.crop ?? { x: 50, y: 50, zoom: 1 };
  return {
    objectPosition: `${crop.x}% ${crop.y}%`,
    transform: `scale(${crop.zoom})`,
    transformOrigin: `${crop.x}% ${crop.y}%`,
  };
}

function placeholderCss(index: number) {
  const colors = props.palette.length > 1 ? props.palette.slice(1) : ['#d6d3d1', '#a8a29e'];
  const a = colors[index % colors.length];
  const b = colors[(index + 1) % colors.length];
  return { background: `linear-gradient(135deg, ${a}, ${b})`, opacity: 0.85 };
}

const fontSize: Record<string, string> = { title: '6.4cqw', subtitle: '2.8cqw', caption: '2.6cqw' };

function textCss(slot: LayoutSlot) {
  const role = slot.role ?? 'caption';
  const st = s.value;
  return {
    fontFamily: role === 'title' ? st.headingFont : st.bodyFont,
    fontSize: fontSize[role],
    fontWeight: role === 'title' ? 600 : 400,
    letterSpacing: role === 'subtitle' ? '0.25em' : undefined,
    textTransform: role === 'subtitle' ? ('uppercase' as const) : undefined,
    textAlign: role === 'caption' && slot.w < 50 ? ('left' as const) : st.titleAlign,
    justifyContent: st.titleAlign === 'left' && !(role === 'caption' && slot.w < 50) ? 'flex-start' : 'center',
    padding: slot.band ? '0 5cqw' : undefined,
    background: slot.band ? 'color-mix(in srgb, var(--page-bg) 82%, transparent)' : undefined,
  };
}

const placeholderText: Record<string, string> = { title: 'Album title', subtitle: 'Date', caption: 'Add a caption' };

function onBlur(slot: LayoutSlot, e: FocusEvent) {
  const text = ((e.target as HTMLElement).innerText ?? '').trim();
  if (text !== (props.slots[slot.id]?.text ?? '')) emit('text-change', slot.id, text);
}
</script>

<template>
  <div class="album-page" :style="pageCss">
    <!-- Decorations live on a child layer: cqw units on the container itself would resolve against the viewport. -->
    <div v-if="pageStyle.decoration !== 'none'" class="deco" :class="`deco-${pageStyle.decoration}`" aria-hidden="true" />
    <template v-for="(slot, i) in layout.slots" :key="slot.id">
      <div v-if="slot.kind === 'photo'" class="slot" :style="box(slot)">
        <div
          class="frame"
          :class="{ selected: editable && selectedSlotId === slot.id, clickable: editable }"
          :style="{ ...frameCss, ...frameBox(slot) }"
          @click="editable && emit('slot-click', slot.id)"
        >
          <div class="photo" :style="{ borderRadius: innerRadius }">
            <img
              v-if="photoFor(slot)"
              :src="thumb ? photoFor(slot)!.thumbUrl : photoFor(slot)!.webUrl"
              :style="imgCss(slot)"
              loading="lazy"
              draggable="false"
              alt=""
            />
            <div v-else-if="placeholder" class="fill" :style="placeholderCss(i)" />
            <div v-else class="fill empty">
              <span v-if="editable">Empty</span>
            </div>
          </div>
        </div>
      </div>
      <div
        v-else
        class="slot text"
        :style="{ ...box(slot), ...textCss(slot) }"
      >
        <!-- Keyed by text so Vue re-creates the node after an edit instead of patching browser-edited DOM. -->
        <div
          :key="`${slot.id}:${slots[slot.id]?.text ?? ''}`"
          class="text-inner"
          :contenteditable="editable ? 'plaintext-only' : 'false'"
          :data-placeholder="editable || placeholder ? placeholderText[slot.role ?? 'caption'] : ''"
          spellcheck="false"
          @blur="onBlur(slot, $event)"
          @keydown.enter.exact.prevent="($event.target as HTMLElement).blur()"
        >{{ slots[slot.id]?.text ?? '' }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.album-page {
  position: relative;
  aspect-ratio: 1 / 1;
  width: 100%;
  overflow: hidden;
  container-type: inline-size;
  user-select: none;
}
.slot {
  position: absolute;
}
.frame {
  position: absolute;
  box-sizing: border-box;
}
.frame.clickable {
  cursor: pointer;
}
.frame.selected {
  outline: 0.6cqw solid #e11d48 !important;
  outline-offset: 0.3cqw !important;
}
.photo {
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.fill {
  width: 100%;
  height: 100%;
}
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--text) 8%, transparent);
  border: 0.3cqw dashed color-mix(in srgb, var(--text) 30%, transparent);
  box-sizing: border-box;
  font-size: 2.4cqw;
  color: color-mix(in srgb, var(--text) 60%, transparent);
}
.text {
  display: flex;
  align-items: center;
  line-height: 1.2;
}
.text-inner {
  width: 100%;
  outline: none;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
.text-inner[contenteditable='plaintext-only'] {
  cursor: text;
  border-radius: 0.5cqw;
}
.text-inner[contenteditable='plaintext-only']:hover,
.text-inner[contenteditable='plaintext-only']:focus {
  box-shadow: 0 0 0 0.25cqw color-mix(in srgb, var(--accent) 60%, transparent);
}
.text-inner:empty::before {
  content: attr(data-placeholder);
  opacity: 0.45;
}

/* Decorations: a layer under the slots, sized in the page's own cqw units. */
.deco {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.deco-confetti {
  background-image:
    radial-gradient(circle at 8% 12%, var(--accent) 0.6cqw, transparent 0.7cqw),
    radial-gradient(circle at 92% 8%, #ffb703 0.5cqw, transparent 0.6cqw),
    radial-gradient(circle at 96% 60%, #3a86ff 0.6cqw, transparent 0.7cqw),
    radial-gradient(circle at 3% 70%, #ffb703 0.45cqw, transparent 0.55cqw),
    radial-gradient(circle at 50% 98%, var(--accent) 0.5cqw, transparent 0.6cqw),
    radial-gradient(circle at 30% 2%, #3a86ff 0.4cqw, transparent 0.5cqw);
}
.deco-paper {
  background-image:
    radial-gradient(ellipse at center, transparent 55%, rgb(80 50 20 / 0.12) 100%),
    repeating-linear-gradient(0deg, rgb(80 50 20 / 0.025) 0 0.2cqw, transparent 0.2cqw 0.8cqw);
}
.deco-dots {
  background-image: radial-gradient(color-mix(in srgb, var(--accent) 35%, transparent) 0.3cqw, transparent 0.35cqw);
  background-size: 5cqw 5cqw;
}
.deco-grid {
  background-image:
    linear-gradient(color-mix(in srgb, var(--accent) 10%, transparent) 0.12cqw, transparent 0.12cqw),
    linear-gradient(90deg, color-mix(in srgb, var(--accent) 10%, transparent) 0.12cqw, transparent 0.12cqw);
  background-size: 5cqw 5cqw;
}
/* A thin accent line inset from the page edge, like a mat. */
.deco-frame {
  inset: 1.6cqw;
  border: 0.25cqw solid color-mix(in srgb, var(--accent) 70%, transparent);
}
.deco-stripes {
  background-image: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent) 7%, transparent) 0 1.5cqw,
    transparent 1.5cqw 4cqw
  );
}
</style>
