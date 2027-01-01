import { z } from 'zod';

/** The public pages a visit can start on. */
export const visitPages = [
  'home',
  'guide',
  'mining',
  'ships',
  'data',
  'compare',
  'register',
] as const;
export const VisitPageSchema = z.enum(visitPages);
export type VisitPage = z.infer<typeof VisitPageSchema>;

export const visitLangs = ['en', 'de'] as const;
export const VisitLangSchema = z.enum(visitLangs);
export type VisitLang = z.infer<typeof VisitLangSchema>;

/** The first page of a page load; nothing about who opened it. */
export const VisitRequestSchema = z.object({ page: VisitPageSchema, lang: VisitLangSchema });
export type VisitRequest = z.infer<typeof VisitRequestSchema>;
