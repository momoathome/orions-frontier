import { z } from 'zod';

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 4_000;

/** What the operator tells all players: a notice without a text, or news with one. */
const AnnouncementBaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string().describe('Plain text; empty for a notice that is only a banner.'),
  createdAt: z.iso.datetime(),
});

export const AnnouncementSchema = AnnouncementBaseSchema.extend({
  bannerUntil: z.iso
    .datetime()
    .nullable()
    .describe('Null when the banner is over, or for news from before the signup.'),
});
export type Announcement = z.infer<typeof AnnouncementSchema>;

export const AdminAnnouncementSchema = AnnouncementBaseSchema.extend({
  bannerUntil: z.iso.datetime(),
});
export type AdminAnnouncement = z.infer<typeof AdminAnnouncementSchema>;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    // PostgreSQL cannot store it.
    .refine((value) => !value.includes('\0'), 'Must not contain a null character');
export const AnnouncementRequestSchema = z.object({
  title: text(ANNOUNCEMENT_TITLE_MAX).min(1),
  body: text(ANNOUNCEMENT_BODY_MAX),
  bannerUntil: z.iso.datetime(),
});
export type AnnouncementRequest = z.infer<typeof AnnouncementRequestSchema>;
