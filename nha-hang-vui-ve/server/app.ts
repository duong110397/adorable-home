import { createHash, randomBytes } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { MAX_SAVE_CHARS, parseGameState } from '../src/game/save';
import {
  normalizeUsername,
  validateCredentials,
  type AuthResponse,
  type ConflictResponse,
  type Credentials,
  type ErrorResponse,
  type PutSaveResponse,
  type SaveRecord,
  type SaveResponse,
} from '../src/shared/api';
import type { Repository, SaveRow } from './db';
import { DEFAULT_SCRYPT_PARAMS, hashPassword, verifyPassword, type ScryptParams } from './passwords';
import { FixedWindowLimiter } from './rate-limit';

export const SESSION_COOKIE = 'nhvv_session';
const SESSION_TTL_MS = 30 * 24 * 3600_000;
/** Gia hạn phiên khi còn dưới mức này, để người chơi thường xuyên không bị đăng xuất. */
const SESSION_RENEW_BELOW_MS = 15 * 24 * 3600_000;
const BODY_LIMIT_BYTES = 2 * MAX_SAVE_CHARS;
const MINUTE = 60_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface AppOptions {
  readonly repo: Repository;
  /** Bật khi chạy sau HTTPS để cookie chỉ gửi qua kết nối mã hóa. */
  readonly secureCookies: boolean;
  readonly now?: () => number;
  readonly passwordParams?: ScryptParams;
  readonly logger?: boolean;
}

interface SessionUser {
  readonly userId: number;
  readonly username: string;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readCredentials(body: unknown): Credentials | ErrorResponse {
  if (!isRecord(body) || typeof body.username !== 'string' || typeof body.password !== 'string') {
    return { error: 'Thiếu tên đăng nhập hoặc mật khẩu.' };
  }
  const username = normalizeUsername(body.username);
  const error = validateCredentials(username, body.password);
  return error ? { error } : { username, password: body.password };
}

const toSaveRecord = (row: SaveRow): SaveRecord => ({
  state: JSON.parse(row.state) as unknown,
  revision: row.revision,
  updatedAt: row.updated_at,
});

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { repo, secureCookies } = options;
  const now = options.now ?? Date.now;
  const passwordParams = options.passwordParams ?? DEFAULT_SCRYPT_PARAMS;

  // Băm sẵn một mật khẩu giả: khi tên đăng nhập không tồn tại vẫn tốn thời gian như khi sai mật khẩu,
  // tránh lộ tên nào đã có qua thời gian phản hồi.
  const dummyHash = await hashPassword(randomBytes(16).toString('hex'), passwordParams);

  const loginByIp = new FixedWindowLimiter(30, 15 * MINUTE, now);
  const loginByAccount = new FixedWindowLimiter(8, 15 * MINUTE, now);
  const registerByIp = new FixedWindowLimiter(10, 60 * MINUTE, now);

  const app = Fastify({ logger: options.logger ?? false, bodyLimit: BODY_LIMIT_BYTES, trustProxy: true });
  await app.register(cookie);

  // Chống CSRF: ngoài cookie SameSite=Strict, chặn yêu cầu ghi đến từ trang khác.
  app.addHook('onRequest', async (request, reply) => {
    if (SAFE_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    if (origin === undefined) return;
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost !== request.headers.host) {
      return reply.code(403).send({ error: 'Yêu cầu không hợp lệ.' } satisfies ErrorResponse);
    }
  });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error, request, reply) => {
    const statusCode = isRecord(error) && typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (statusCode === 413) {
      return reply.code(413).send({ error: 'Dữ liệu gửi lên quá lớn.' } satisfies ErrorResponse);
    }
    if (statusCode < 500) {
      return reply.code(statusCode).send({ error: 'Yêu cầu không hợp lệ.' } satisfies ErrorResponse);
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'Máy chủ gặp lỗi, vui lòng thử lại.' } satisfies ErrorResponse);
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'Không tìm thấy.' } satisfies ErrorResponse));

  // ------------------------------------------------------------ Phiên đăng nhập

  function startSession(reply: FastifyReply, userId: number): void {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = now() + SESSION_TTL_MS;
    repo.createSession(hashToken(token), userId, expiresAt, now());
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'strict',
      path: '/',
      expires: new Date(expiresAt),
    });
  }

  function currentUser(request: FastifyRequest): SessionUser | null {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return null;
    const tokenHash = hashToken(token);
    const session = repo.findSession(tokenHash);
    if (!session) return null;
    if (session.expires_at <= now()) {
      repo.deleteSession(tokenHash);
      return null;
    }
    if (session.expires_at - now() < SESSION_RENEW_BELOW_MS) {
      repo.extendSession(tokenHash, now() + SESSION_TTL_MS);
    }
    return { userId: session.user_id, username: session.username };
  }

  function requireUser(request: FastifyRequest, reply: FastifyReply): SessionUser | null {
    const user = currentUser(request);
    if (!user) void reply.code(401).send({ error: 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.' } satisfies ErrorResponse);
    return user;
  }

  function tooManyAttempts(reply: FastifyReply, retryAfterMs: number): FastifyReply {
    const minutes = Math.ceil(retryAfterMs / MINUTE);
    return reply
      .code(429)
      .header('Retry-After', String(Math.ceil(retryAfterMs / 1000)))
      .send({ error: `Bạn thử quá nhiều lần, hãy đợi ${minutes} phút.` } satisfies ErrorResponse);
  }

  app.get('/api/health', async () => ({ ok: true }));

  // ------------------------------------------------------------ Tài khoản

  app.post('/api/auth/register', async (request, reply) => {
    const limit = registerByIp.consume(request.ip);
    if (!limit.allowed) return tooManyAttempts(reply, limit.retryAfterMs);

    const credentials = readCredentials(request.body);
    if ('error' in credentials) return reply.code(400).send(credentials);
    if (repo.findUserByUsername(credentials.username)) {
      return reply.code(409).send({ error: 'Tên đăng nhập này đã có người dùng.' } satisfies ErrorResponse);
    }

    const passwordHash = await hashPassword(credentials.password, passwordParams);
    const userId = repo.createUser(credentials.username, passwordHash, now());
    if (userId === null) {
      return reply.code(409).send({ error: 'Tên đăng nhập này đã có người dùng.' } satisfies ErrorResponse);
    }
    startSession(reply, userId);
    return reply.code(201).send({ user: { username: credentials.username } } satisfies AuthResponse);
  });

  app.post('/api/auth/login', async (request, reply) => {
    const ipLimit = loginByIp.consume(request.ip);
    if (!ipLimit.allowed) return tooManyAttempts(reply, ipLimit.retryAfterMs);

    const credentials = readCredentials(request.body);
    if ('error' in credentials) {
      return reply.code(401).send({ error: 'Sai tên đăng nhập hoặc mật khẩu.' } satisfies ErrorResponse);
    }
    const accountKey = `${request.ip}|${credentials.username}`;
    const accountLimit = loginByAccount.consume(accountKey);
    if (!accountLimit.allowed) return tooManyAttempts(reply, accountLimit.retryAfterMs);

    const user = repo.findUserByUsername(credentials.username);
    const passwordOk = await verifyPassword(credentials.password, user?.password_hash ?? dummyHash);
    if (!user || !passwordOk) {
      return reply.code(401).send({ error: 'Sai tên đăng nhập hoặc mật khẩu.' } satisfies ErrorResponse);
    }

    loginByAccount.reset(accountKey);
    startSession(reply, user.id);
    return reply.send({ user: { username: user.username } } satisfies AuthResponse);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) repo.deleteSession(hashToken(token));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/api/auth/me', async (request, reply) => {
    const user = requireUser(request, reply);
    if (!user) return reply;
    return reply.send({ user: { username: user.username } } satisfies AuthResponse);
  });

  // ------------------------------------------------------------ Tiến trình

  app.get('/api/save', async (request, reply) => {
    const user = requireUser(request, reply);
    if (!user) return reply;
    const row = repo.getSave(user.userId);
    return reply.send({ save: row ? toSaveRecord(row) : null } satisfies SaveResponse);
  });

  app.put('/api/save', async (request, reply) => {
    const user = requireUser(request, reply);
    if (!user) return reply;

    const body = request.body;
    if (!isRecord(body) || !Number.isInteger(body.baseRevision) || (body.baseRevision as number) < 0) {
      return reply.code(400).send({ error: 'Thiếu thông tin phiên bản tiến trình.' } satisfies ErrorResponse);
    }
    // Không tin dữ liệu từ client: kiểm tra và chuẩn hóa bằng đúng bộ kiểm tra của game.
    const state = parseGameState(body.state, now());
    if (!state) return reply.code(400).send({ error: 'Dữ liệu tiến trình không hợp lệ.' } satisfies ErrorResponse);
    const json = JSON.stringify(state);
    if (json.length > MAX_SAVE_CHARS) {
      return reply.code(413).send({ error: 'Dữ liệu gửi lên quá lớn.' } satisfies ErrorResponse);
    }

    const result = repo.putSave(user.userId, json, body.baseRevision as number, now());
    if (!result.ok) {
      if (!result.current) {
        return reply.code(409).send({ error: 'Phiên bản tiến trình không khớp.' } satisfies ErrorResponse);
      }
      return reply.code(409).send({
        error: 'Tiến trình đã được lưu từ thiết bị khác.',
        save: toSaveRecord(result.current),
      } satisfies ConflictResponse);
    }
    return reply.send({ revision: result.revision, updatedAt: now() } satisfies PutSaveResponse);
  });

  return app;
}
