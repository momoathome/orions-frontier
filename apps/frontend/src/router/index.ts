import type { Component } from 'vue';
import { createMemoryHistory, createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { pageTitle } from '../shared/lib/page-title.js';
import { sitePages, type SitePage, type SitePageKey } from '../shared/lib/site-pages.js';
import { useAuthStore } from '../features/auth/index.js';

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean;
    guestOnly?: boolean;
    /** In front of the game's name in the tab. */
    title?: string;
    /** Public page with its own texts for search engines, prerendered by the build. */
    page?: SitePage;
  }
}

const siteViews: Record<SitePageKey, () => Promise<Component>> = {
  home: () => import('../features/site/index.js').then((m) => m.LandingView),
  guide: () => import('../features/site/index.js').then((m) => m.GuideView),
  ships: () => import('../features/site/index.js').then((m) => m.ShipsView),
  data: () => import('../features/site/index.js').then((m) => m.DataView),
  compare: () => import('../features/site/index.js').then((m) => m.CompareView),
};

const routes: RouteRecordRaw[] = [
  ...sitePages.map((page) => ({
    path: page.path,
    component: siteViews[page.key],
    props: { lang: page.lang },
    meta: { page, guestOnly: page.key === 'home' },
  })),
  {
    path: '/login',
    name: 'Login',
    component: () => import('../features/auth/index.js').then((m) => m.LoginView),
    meta: { guestOnly: true, title: 'Log in' },
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('../features/auth/index.js').then((m) => m.RegisterView),
    meta: { guestOnly: true, title: 'Start your station' },
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('../features/auth/index.js').then((m) => m.ForgotPasswordView),
    meta: { title: 'Reset your password' },
  },
  {
    path: '/reset-password',
    name: 'ResetPassword',
    component: () => import('../features/auth/index.js').then((m) => m.ResetPasswordView),
    meta: { title: 'Choose a new password' },
  },
  {
    path: '/imprint',
    name: 'Imprint',
    component: () => import('../features/legal/index.js').then((m) => m.ImprintView),
    meta: { title: 'Imprint' },
  },
  {
    path: '/privacy',
    name: 'Privacy',
    component: () => import('../features/legal/index.js').then((m) => m.PrivacyView),
    meta: { title: 'Privacy' },
  },
  {
    path: '/map',
    name: 'Map',
    // The map chunk (Pixi) stays lazy; auth is in the main bundle anyway.
    component: () => import('../features/map/index.js').then((m) => m.MapView),
    meta: { requiresAuth: true },
  },
  {
    path: '/:path(.*)*',
    name: 'NotFound',
    component: () => import('../features/auth/index.js').then((m) => m.NotFoundView),
    meta: { title: 'Page not found' },
  },
];

export const router = createRouter({
  history: import.meta.env.SSR ? createMemoryHistory() : createWebHistory(),
  routes,
});

router.afterEach((to) => {
  if (import.meta.env.SSR) return;
  document.title = to.meta.page?.title ?? pageTitle(to.meta.title);
  document.documentElement.lang = to.meta.page?.lang ?? 'en';
});

router.beforeEach((to) => {
  const authStore = useAuthStore();

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: 'Login' };
  }

  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return { name: 'Map' };
  }

  return true;
});
