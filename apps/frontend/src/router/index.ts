import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { pageTitle } from '../shared/lib/page-title.js';
import { useAuthStore } from '../features/auth/index.js';

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean;
    guestOnly?: boolean;
    /** In front of the game's name in the tab. */
    title?: string;
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Landing',
    component: () => import('../features/auth/index.js').then((m) => m.LandingView),
    meta: { guestOnly: true },
  },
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
  history: createWebHistory(),
  routes,
});

router.afterEach((to) => {
  document.title = pageTitle(to.meta.title);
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
