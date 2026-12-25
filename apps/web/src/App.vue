<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink, RouterView } from 'vue-router';

const menuOpen = ref(false);
const links = [
  { to: '/create', label: 'Create album' },
  { to: '/templates', label: 'Templates' },
  { to: '/photos', label: 'My photos' },
  { to: '/albums', label: 'My albums' },
];
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <header class="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <RouterLink to="/" class="flex items-center gap-2 font-semibold text-stone-900">
          <img src="/favicon.svg" alt="" class="size-7" />
          Photo Book
        </RouterLink>
        <nav class="hidden gap-1 sm:flex">
          <RouterLink
            v-for="l in links"
            :key="l.to"
            :to="l.to"
            class="rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
            active-class="!text-rose-700 bg-rose-50"
          >
            {{ l.label }}
          </RouterLink>
        </nav>
        <button class="btn-ghost sm:hidden" aria-label="Menu" @click="menuOpen = !menuOpen">
          <svg class="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
      <nav v-if="menuOpen" class="border-t border-stone-200 px-4 py-2 sm:hidden">
        <RouterLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="block rounded-lg px-3 py-2 text-sm font-medium text-stone-700"
          active-class="text-rose-700 bg-rose-50"
          @click="menuOpen = false"
        >
          {{ l.label }}
        </RouterLink>
      </nav>
    </header>

    <main class="flex-1">
      <RouterView />
    </main>

    <footer class="border-t border-stone-200 py-6 text-center text-xs text-stone-500">
      Photo Book · Your photos stay private to your browser session.
    </footer>
  </div>
</template>
