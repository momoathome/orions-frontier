import type { FastifyInstance } from 'fastify';
import type { UserRole } from '@orions-frontier/shared';
import { appUrl, sendMail } from './mail.js';

const LINK_LIFETIME = '30m';

/** Mails the account a link for a new password; the token version in it lets it work only once. */
export async function sendResetMail(
  app: Pick<FastifyInstance, 'jwt' | 'resetTokenKey'>,
  user: { id: string; username: string; email: string; role: UserRole; tokenVersion: number }
): Promise<void> {
  const token = app.jwt.sign(
    { userId: user.id, role: user.role, tokenVersion: user.tokenVersion },
    { key: app.resetTokenKey, expiresIn: LINK_LIFETIME }
  );
  await sendMail({
    to: user.email,
    subject: "Reset your Orion's Frontier password",
    // Behind #, so the token never reaches a server log.
    text: [
      `Hello ${user.username},`,
      'open this link to choose a new password. It works once and for 30 minutes:',
      `${appUrl()}/reset-password#${token}`,
      'If you did not ask for this, ignore this mail; your password stays as it is.',
    ].join('\n\n'),
  });
}
