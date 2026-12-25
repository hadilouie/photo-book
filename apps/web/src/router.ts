import { createRouter, createWebHistory } from 'vue-router';

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', name: 'home', component: () => import('./views/HomeView.vue') },
    { path: '/create', name: 'create', component: () => import('./views/CreateView.vue') },
    { path: '/templates', name: 'templates', component: () => import('./views/TemplatesView.vue') },
    {
      path: '/templates/:id',
      name: 'template',
      component: () => import('./views/TemplateDetailView.vue'),
      props: true,
    },
    { path: '/photos', name: 'photos', component: () => import('./views/PhotosView.vue') },
    { path: '/albums', name: 'albums', component: () => import('./views/AlbumsView.vue') },
    { path: '/albums/:id', name: 'album', component: () => import('./views/AlbumView.vue'), props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
