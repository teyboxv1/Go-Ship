import { UserSchema, type User } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  email: string;
  name: string;
  created_at: string;
}
const toUser = (r: Row): User =>
  UserSchema.parse({ id: r.id, email: r.email, name: r.name, createdAt: r.created_at });

export const createUserRepo = (db: Db) => ({
  byEmail(email: string): User | null {
    const r = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as
      Row | undefined;
    return r ? toUser(r) : null;
  },
  insert(u: User): void {
    db.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)').run(
      u.id,
      u.email.toLowerCase(),
      u.name,
      u.createdAt,
    );
  },
  createSession(token: string, userId: string, expiresAt: string): void {
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      userId,
      expiresAt,
    );
  },
  /** Returns the user for a valid, unexpired session token. */
  bySession(token: string, now: string): User | null {
    const r = db
      .prepare(
        'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?',
      )
      .get(token, now) as Row | undefined;
    return r ? toUser(r) : null;
  },
  deleteSession(token: string): void {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  },
});
export type UserRepo = ReturnType<typeof createUserRepo>;
