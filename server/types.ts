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
  lineUserId: string;
  role: UserRole;
  /** Epoch ms of the last write; absent in sessions issued before renewal existed. */
  renewedAt?: number;
};

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: User;
    db: Db;
  };
};
