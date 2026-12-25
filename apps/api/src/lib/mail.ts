import { logger } from './logger.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Sends over SMTP_URL. Production requires it (env.ts); without it the mail goes to the log. */
export async function sendMail(mail: Mail): Promise<void> {
  const url = process.env['SMTP_URL'];
  if (!url) {
    logger.info({ mail }, 'No SMTP_URL set, mail not sent');
    return;
  }
  const { createTransport } = await import('nodemailer');
  await createTransport(url).sendMail({ from: process.env['MAIL_FROM'], ...mail });
}

/** Public address of the game without a trailing slash. */
export const appUrl = () => process.env['APP_URL'] || 'http://localhost:5173';
