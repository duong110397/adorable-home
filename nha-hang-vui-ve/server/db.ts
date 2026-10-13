import Database from 'better-sqlite3';

export type Db = Database.Database;

/** Mỗi phần tử là một bước nâng cấp schema; chỉ được thêm vào cuối, không sửa bước cũ. */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    username      TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL,
    created_at    INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_expires_at ON sessions(expires_at);
  CREATE TABLE saves (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    state      TEXT    NOT NULL,
    revision   INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
];

export function openDatabase(file: string): Db {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

function migrate(db: Db): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  MIGRATIONS.slice(current).forEach((sql, index) => {
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${current + index + 1}`);
    })();
  });
}

export interface UserRow {
  readonly id: number;
  readonly username: string;
  readonly password_hash: string;
}

export interface SessionRow {
  readonly user_id: number;
  readonly username: string;
  readonly expires_at: number;
}

export interface SaveRow {
  readonly state: string;
  readonly revision: number;
  readonly updated_at: number;
}

export type PutSaveResult =
  | { readonly ok: true; readonly revision: number }
  | { readonly ok: false; readonly current: SaveRow | undefined };

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

export function createRepository(db: Db) {
  const stmt = {
    findUser: db.prepare<[string], UserRow>('SELECT id, username, password_hash FROM users WHERE username = ?'),
    insertUser: db.prepare<[string, string, number]>(
      'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)',
    ),
    insertSession: db.prepare<[string, number, number, number]>(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    ),
    findSession: db.prepare<[string], SessionRow>(
      `SELECT s.user_id, u.username, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    ),
    extendSession: db.prepare<[number, string]>('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare<[string]>('DELETE FROM sessions WHERE token_hash = ?'),
    deleteExpired: db.prepare<[number]>('DELETE FROM sessions WHERE expires_at <= ?'),
    getSave: db.prepare<[number], SaveRow>('SELECT state, revision, updated_at FROM saves WHERE user_id = ?'),
    insertSave: db.prepare<[number, string, number, number]>(
      'INSERT INTO saves (user_id, state, revision, updated_at) VALUES (?, ?, ?, ?)',
    ),
    updateSave: db.prepare<[string, number, number, number, number]>(
      'UPDATE saves SET state = ?, revision = ?, updated_at = ? WHERE user_id = ? AND revision = ?',
    ),
  };

  const putSave = db.transaction((userId: number, state: string, baseRevision: number, now: number): PutSaveResult => {
    const current = stmt.getSave.get(userId);
    if ((current?.revision ?? 0) !== baseRevision) return { ok: false, current };
    const revision = baseRevision + 1;
    if (current) stmt.updateSave.run(state, revision, now, userId, baseRevision);
    else stmt.insertSave.run(userId, state, revision, now);
    return { ok: true, revision };
  });

  return {
    findUserByUsername: (username: string): UserRow | undefined => stmt.findUser.get(username),

    /** Trả về id người dùng mới, hoặc `null` nếu tên đã tồn tại. */
    createUser(username: string, passwordHash: string, now: number): number | null {
      try {
        return Number(stmt.insertUser.run(username, passwordHash, now).lastInsertRowid);
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    createSession(tokenHash: string, userId: number, expiresAt: number, now: number): void {
      stmt.insertSession.run(tokenHash, userId, expiresAt, now);
    },
    findSession: (tokenHash: string): SessionRow | undefined => stmt.findSession.get(tokenHash),
    extendSession(tokenHash: string, expiresAt: number): void {
      stmt.extendSession.run(expiresAt, tokenHash);
    },
    deleteSession(tokenHash: string): void {
      stmt.deleteSession.run(tokenHash);
    },
    deleteExpiredSessions: (now: number): number => stmt.deleteExpired.run(now).changes,

    getSave: (userId: number): SaveRow | undefined => stmt.getSave.get(userId),
    /** Ghi bản lưu nếu `baseRevision` khớp revision hiện tại (chống ghi đè giữa các thiết bị). */
    putSave: (userId: number, state: string, baseRevision: number, now: number): PutSaveResult =>
      putSave(userId, state, baseRevision, now),
  };
}

export type Repository = ReturnType<typeof createRepository>;
