import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

// `cf d1 ... --local` only accepts UUIDs, so local D1 has a fixed one. The
// `db:*` scripts in package.json use the same value.
const LOCAL_D1_ID = "00000000-0000-4000-8000-000000000000";

export default defineConfig(({ mode }) => {
  const isLocal = mode === "development";

  return {
    worker: {
      name: "nitonabbc-app",
      compatibilityDate: "2025-04-01",
      entrypoint,
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      env: {
        // Without an ID, `cf deploy` finds the production database by name
        DB: bindings.d1({
          name: "nitonabbc-db",
          id: isLocal ? LOCAL_D1_ID : undefined,
        }),
        SESSION_KV: bindings.kv(),
        LINE_CHANNEL_ID: bindings.secret(),
        LINE_CHANNEL_SECRET: bindings.secret(),
        // Skips LINE login, so production builds must never declare it
        ...(isLocal ? { DEV_AUTH: bindings.secret() } : {}),
      },
    },
  };
});
