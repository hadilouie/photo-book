import { randomUUID } from 'node:crypto';
import fp from 'fastify-plugin';
import cookie from '@fastify/cookie';

declare module 'fastify' {
  interface FastifyRequest {
    /** Anonymous owner id until accounts exist (roadmap phase 4). */
    ownerId: string;
  }
}

const COOKIE = 'pb_owner';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Gives every browser a private, signed, http-only session cookie.
 * All photos and albums are scoped to it.
 */
export default fp<{ secret: string; secure: boolean }>(async (app, opts) => {
  await app.register(cookie, { secret: opts.secret });
  app.decorateRequest('ownerId', '');

  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    const raw = req.cookies[COOKIE];
    if (raw) {
      const result = req.unsignCookie(raw);
      if (result.valid && result.value && UUID_RE.test(result.value)) {
        req.ownerId = result.value;
        return;
      }
    }
    req.ownerId = randomUUID();
    reply.setCookie(COOKIE, req.ownerId, {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: opts.secure,
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  });
});
