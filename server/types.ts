import type { Db } from "./db/index.ts";

export type UserRole = "admin" | "member";

export type User = {
  id: number;
  name: string;
  role: UserRole;
  lineUserId: string;
  isActive: boolean;
};

export type SessionData = {
  userId: number;
  /** The member's token at login. Replacing it on the user ends the session. */
  inviteToken: string;
  role: UserRole;
  /** Epoch ms of the last write. */
  renewedAt: number;
};

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: User;
    db: Db;
  };
};
