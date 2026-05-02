// Opaque-token session store, in-memory. Frontend gets the token from
// /api/auth/verify and sends it as `Authorization: Bearer <token>` on
// subsequent requests.

import { randomBytes } from "node:crypto";

export type RoleName = "ADMIN" | "PROFESSOR" | "STUDENT" | "UNKNOWN";

export interface Session {
  token: string;
  address: `0x${string}`;
  role: RoleName;
  groupId: `0x${string}`;
  expiresAt: number;
}

const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const sessions = new Map<string, Session>();

export function createSession(args: {
  address: `0x${string}`;
  role: RoleName;
  groupId: `0x${string}`;
}): Session {
  const token = randomBytes(32).toString("hex");
  const session: Session = {
    token,
    address: args.address,
    role: args.role,
    groupId: args.groupId,
    expiresAt: Date.now() + TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

export function getSession(token: string): Session | null {
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return s;
}

export function deleteSession(token: string): void {
  sessions.delete(token);
}
