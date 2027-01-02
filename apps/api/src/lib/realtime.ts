import type { FastifyInstance } from 'fastify';
import { type RawData, WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import type {
  JwtPayload,
  RealtimeEvents,
  RealtimeEventType,
  UserRole,
} from '@orions-frontier/shared';
import { logger } from './logger.js';

type RealtimeApp = Pick<FastifyInstance, 'server' | 'jwt'>;
/** Current role, null for a closed account or a changed password; a valid token is not enough. */
export type ActiveRoleLookup = (session: JwtPayload) => Promise<UserRole | null>;

const clientMessageSchema = z.object({
  type: z.string(),
  payload: z.object({ token: z.string().optional() }).optional(),
});

interface ServerMessage {
  type: string;
  payload?: object;
  timestamp: number;
}

// known-limit: process-local fan-out assumes one API instance; add a broker when horizontally scaling.
const clients = new Map<string, Set<WebSocket>>();

/** Sockets whose session is being looked up, so a lock in that moment reaches them as well. */
const authenticating = new Map<WebSocket, string>();

/** One per open tab; more than this is a script, not a player. */
const MAX_SOCKETS_PER_USER = 10;

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export function publishUserEvent<K extends RealtimeEventType>(
  userId: string,
  type: K,
  payload: RealtimeEvents[K]
): void {
  const message = { type, payload, timestamp: Date.now() };
  for (const socket of clients.get(userId) ?? []) send(socket, message);
}

/** Everyone online. */
export function publishToEveryone<K extends RealtimeEventType>(
  type: K,
  payload: RealtimeEvents[K]
): void {
  for (const userId of clients.keys()) publishUserEvent(userId, type, payload);
}

type SessionCheck = { status: 'valid'; role: UserRole } | { status: 'invalid' | 'unavailable' };

/** Null once the token is expired or was never ours. */
function readToken(app: RealtimeApp, token: string): JwtPayload | null {
  try {
    return app.jwt.verify<JwtPayload>(token);
  } catch {
    return null;
  }
}

/** 'invalid' only when the token or account is confirmed bad; a failed lookup is 'unavailable'. */
async function checkSession(
  activeRole: ActiveRoleLookup,
  payload: JwtPayload | null
): Promise<SessionCheck> {
  if (!payload) return { status: 'invalid' };
  try {
    const role = await activeRole(payload);
    return role ? { status: 'valid', role } : { status: 'invalid' };
  } catch {
    return { status: 'unavailable' };
  }
}

/** 4401 makes the client drop its token; 1013 (Try Again Later) makes it reconnect with it. */
function closeFor(socket: WebSocket, status: 'invalid' | 'unavailable'): void {
  if (status === 'invalid') socket.close(4401, 'Unauthorized');
  else socket.close(1013, 'Session check unavailable');
}

/** Ends every connection of the user at once; the client drops its token and goes to the login. */
export function closeUserSockets(userId: string): void {
  const pending = [...authenticating].filter(([, id]) => id === userId).map(([socket]) => socket);
  for (const socket of [...(clients.get(userId) ?? []), ...pending]) closeFor(socket, 'invalid');
}

export function attachRealtimeServer(
  app: RealtimeApp,
  activeRole: ActiveRoleLookup
): WebSocketServer {
  const server = new WebSocketServer({ server: app.server, maxPayload: 4_096 });

  server.on('connection', (socket) => {
    let userId: string | null = null;
    let token = '';
    // One session check at a time, so a flood of messages cannot flood the database.
    let checking = false;
    const authTimeout = setTimeout(() => {
      // Not 4401: a slow database must not cost the client its stored token.
      socket.close(4408, 'Authentication timeout');
    }, 10_000);

    // Without a listener an oversized message or broken frame would end the process; ws closes the
    // socket itself. Debug level, since anyone can trigger it without logging in.
    socket.on('error', (error) => {
      logger.debug({ err: error }, 'WebSocket protocol error');
    });

    const handleMessage = async (raw: RawData) => {
      if (checking) return;
      try {
        const text = Buffer.concat(
          Array.isArray(raw) ? raw : [Buffer.isBuffer(raw) ? raw : Buffer.from(raw)]
        ).toString();
        const message = clientMessageSchema.parse(JSON.parse(text));

        if (!userId) {
          const offered = message.payload?.token;
          if (message.type !== 'authenticate' || typeof offered !== 'string') {
            socket.close(4401, 'Unauthorized');
            return;
          }

          checking = true;
          const claimed = readToken(app, offered);
          if (claimed) authenticating.set(socket, claimed.userId);
          const session = await checkSession(activeRole, claimed);
          authenticating.delete(socket);
          checking = false;
          if (socket.readyState !== WebSocket.OPEN) return;
          if (!claimed || session.status !== 'valid') {
            closeFor(socket, session.status === 'unavailable' ? 'unavailable' : 'invalid');
            return;
          }
          const userClients = clients.get(claimed.userId) ?? new Set<WebSocket>();
          if (userClients.size >= MAX_SOCKETS_PER_USER) {
            socket.close(1013, 'Too many connections');
            return;
          }
          const { role } = session;
          userId = claimed.userId;
          token = offered;
          clearTimeout(authTimeout);
          userClients.add(socket);
          clients.set(userId, userClients);
          send(socket, {
            type: 'authenticated',
            payload: { userId, role },
            timestamp: Date.now(),
          });
          return;
        }

        if (message.type === 'ping') {
          // Like every HTTP request, each ping rechecks token expiry and account status.
          checking = true;
          const session = await checkSession(activeRole, readToken(app, token));
          checking = false;
          if (session.status !== 'valid') {
            closeFor(socket, session.status);
            return;
          }
          send(socket, { type: 'pong', timestamp: Date.now() });
        }
      } catch {
        if (!userId) socket.close(4401, 'Unauthorized');
      }
    };
    socket.on('message', (raw) => void handleMessage(raw));

    socket.on('close', () => {
      clearTimeout(authTimeout);
      if (!userId) return;
      const userClients = clients.get(userId);
      userClients?.delete(socket);
      if (userClients?.size === 0) clients.delete(userId);
    });
  });

  return server;
}
