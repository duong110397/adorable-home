import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from '../src/game/state';
import { buildApp, SESSION_COOKIE } from './app';
import { createRepository, openDatabase, type Db } from './db';
import { hashPassword, verifyPassword } from './passwords';
import { FixedWindowLimiter } from './rate-limit';

// Tham số scrypt nhẹ cho test chạy nhanh; production dùng DEFAULT_SCRYPT_PARAMS.
const FAST_SCRYPT = { N: 2 ** 10, r: 8, p: 1 };
const HOST = 'localhost:6001';
const T0 = 1_700_000_000_000;

let db: Db;
let app: FastifyInstance;
let clock: number;

beforeEach(async () => {
  clock = T0;
  db = openDatabase(':memory:');
  app = await buildApp({ repo: createRepository(db), secureCookies: false, now: () => clock, passwordParams: FAST_SCRYPT });
});

afterEach(async () => {
  await app.close();
  db.close();
});

function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name === SESSION_COOKIE);
  if (!cookie) throw new Error('Không có cookie phiên');
  return `${SESSION_COOKIE}=${cookie.value}`;
}

function send(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown, cookie?: string) {
  return app.inject({
    method,
    url,
    headers: { host: HOST, origin: `http://${HOST}`, ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { payload: body as object }),
  });
}

async function register(username = 'nguyenvana', password = 'matkhau123'): Promise<string> {
  const res = await send('POST', '/api/auth/register', { username, password });
  expect(res.statusCode).toBe(201);
  return sessionCookie(res);
}

describe('mật khẩu', () => {
  it('băm có salt và kiểm tra đúng', async () => {
    const a = await hashPassword('bí-mật-123', FAST_SCRYPT);
    const b = await hashPassword('bí-mật-123', FAST_SCRYPT);
    expect(a).not.toBe(b);
    expect(a).not.toContain('bí-mật-123');
    expect(await verifyPassword('bí-mật-123', a)).toBe(true);
    expect(await verifyPassword('sai', a)).toBe(false);
  });

  it('từ chối chuỗi băm lạ hoặc tham số quá lớn', async () => {
    expect(await verifyPassword('x', 'md5$abc')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$1099511627776$8$1$AAAA$AAAA')).toBe(false);
  });
});

describe('đăng ký và đăng nhập', () => {
  it('đăng ký tạo phiên, cookie HttpOnly + SameSite=Strict', async () => {
    const res = await send('POST', '/api/auth/register', { username: '  NguyenVanA ', password: 'matkhau123' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ user: { username: 'nguyenvana' } });
    const cookie = res.cookies.find((c) => c.name === SESSION_COOKIE);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Strict');

    const me = await send('GET', '/api/auth/me', undefined, sessionCookie(res));
    expect(me.json()).toEqual({ user: { username: 'nguyenvana' } });
  });

  it('không lưu token gốc trong database', async () => {
    const cookie = await register();
    const token = cookie.split('=')[1]!;
    const rows = db.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(token);
  });

  it('từ chối tên trùng và dữ liệu sai định dạng', async () => {
    await register();
    expect((await send('POST', '/api/auth/register', { username: 'nguyenvana', password: 'khac12345' })).statusCode).toBe(409);
    expect((await send('POST', '/api/auth/register', { username: 'a', password: 'matkhau123' })).statusCode).toBe(400);
    expect((await send('POST', '/api/auth/register', { username: 'hợp_lệ', password: 'matkhau123' })).statusCode).toBe(400);
    expect((await send('POST', '/api/auth/register', { username: 'hople', password: 'ngan' })).statusCode).toBe(400);
  });

  it('sai mật khẩu và sai tên trả cùng một thông báo', async () => {
    await register();
    const wrongPassword = await send('POST', '/api/auth/login', { username: 'nguyenvana', password: 'saimatkhau' });
    const wrongUser = await send('POST', '/api/auth/login', { username: 'khongcoai', password: 'saimatkhau' });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongUser.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(wrongUser.json());

    const ok = await send('POST', '/api/auth/login', { username: 'NguyenVanA', password: 'matkhau123' });
    expect(ok.statusCode).toBe(200);
  });

  it('khóa tạm khi thử sai quá nhiều lần', async () => {
    await register();
    let last = 0;
    for (let i = 0; i < 9; i++) {
      last = (await send('POST', '/api/auth/login', { username: 'nguyenvana', password: 'saimatkhau' })).statusCode;
    }
    expect(last).toBe(429);
    // Đúng mật khẩu cũng bị chặn cho tới khi hết khung thời gian.
    expect((await send('POST', '/api/auth/login', { username: 'nguyenvana', password: 'matkhau123' })).statusCode).toBe(429);
    clock += 16 * 60_000;
    expect((await send('POST', '/api/auth/login', { username: 'nguyenvana', password: 'matkhau123' })).statusCode).toBe(200);
  });

  it('đăng xuất xóa phiên', async () => {
    const cookie = await register();
    expect((await send('POST', '/api/auth/logout', undefined, cookie)).statusCode).toBe(204);
    expect((await send('GET', '/api/auth/me', undefined, cookie)).statusCode).toBe(401);
  });

  it('phiên hết hạn sau 30 ngày không dùng', async () => {
    const cookie = await register();
    clock += 31 * 24 * 3600_000;
    expect((await send('GET', '/api/auth/me', undefined, cookie)).statusCode).toBe(401);
  });

  it('chặn yêu cầu ghi từ trang khác (CSRF)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { host: HOST, origin: 'https://trang-xau.example' },
      payload: { username: 'nguyenvanb', password: 'matkhau123' },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('lưu tiến trình theo tài khoản', () => {
  it('cần đăng nhập', async () => {
    expect((await send('GET', '/api/save')).statusCode).toBe(401);
    expect((await send('PUT', '/api/save', { state: {}, baseRevision: 0 })).statusCode).toBe(401);
  });

  it('lưu rồi đọc lại, revision tăng dần', async () => {
    const cookie = await register();
    expect((await send('GET', '/api/save', undefined, cookie)).json()).toEqual({ save: null });

    const state = { ...createInitialState(T0), coins: 999 };
    const first = await send('PUT', '/api/save', { state, baseRevision: 0 }, cookie);
    expect(first.statusCode).toBe(200);
    expect(first.json().revision).toBe(1);

    const loaded = (await send('GET', '/api/save', undefined, cookie)).json();
    expect(loaded.save.revision).toBe(1);
    expect(loaded.save.state.coins).toBe(999);

    const second = await send('PUT', '/api/save', { state: { ...state, coins: 1000 }, baseRevision: 1 }, cookie);
    expect(second.json().revision).toBe(2);
  });

  it('thiết bị cũ không ghi đè được tiến trình mới hơn', async () => {
    const cookie = await register();
    const state = createInitialState(T0);
    await send('PUT', '/api/save', { state: { ...state, coins: 500 }, baseRevision: 0 }, cookie);
    const stale = await send('PUT', '/api/save', { state: { ...state, coins: 1 }, baseRevision: 0 }, cookie);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().save.state.coins).toBe(500);
  });

  it('mỗi tài khoản có tiến trình riêng', async () => {
    const a = await register('nguoichoia');
    const b = await register('nguoichoib');
    await send('PUT', '/api/save', { state: { ...createInitialState(T0), coins: 111 }, baseRevision: 0 }, a);
    expect((await send('GET', '/api/save', undefined, b)).json()).toEqual({ save: null });
  });

  it('từ chối dữ liệu game không hợp lệ', async () => {
    const cookie = await register();
    expect((await send('PUT', '/api/save', { state: { coins: -5 }, baseRevision: 0 }, cookie)).statusCode).toBe(400);
    expect((await send('PUT', '/api/save', { state: createInitialState(T0), baseRevision: -1 }, cookie)).statusCode).toBe(400);
  });
});

describe('health', () => {
  it('trả về ok', async () => {
    const res = await send('GET', '/api/health');
    expect(res.json()).toEqual({ ok: true });
  });
});

describe('giới hạn tần suất', () => {
  it('mở lại sau khi hết khung thời gian', () => {
    let now = 0;
    const limiter = new FixedWindowLimiter(2, 1000, () => now);
    expect(limiter.consume('k').allowed).toBe(true);
    expect(limiter.consume('k').allowed).toBe(true);
    expect(limiter.consume('k').allowed).toBe(false);
    now = 1001;
    expect(limiter.consume('k').allowed).toBe(true);
  });
});
