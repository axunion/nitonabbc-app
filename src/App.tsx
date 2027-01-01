import type { RouteSectionProps } from "@solidjs/router";
import { Errored, Loading, Show } from "solid-js";
import { logout } from "@/api/auth.ts";
import { Toaster } from "@/components/Toast/index.ts";
import { Login } from "@/pages/Login";
import { AuthProvider } from "@/store/AuthContext.tsx";
import { createAuthStore } from "@/store/auth.ts";
import { LocaleProvider, useLocale } from "@/store/LocaleContext.tsx";
import styles from "./App.module.css";

// Without a boundary, an uncaught error halts the app on a blank screen
function AppError() {
  const { t } = useLocale();
  return (
    <div class={styles.error} role="alert">
      <p class={styles.errorMessage}>{t("common.loadError")}</p>
      <button
        type="button"
        class={styles.reloadButton}
        onClick={() => window.location.reload()}
      >
        {t("common.reload")}
      </button>
    </div>
  );
}

function App(props: RouteSectionProps) {
  const { user, refetch } = createAuthStore();

  async function handleLogout() {
    await logout();
    await refetch();
  }

  return (
    <LocaleProvider>
      <Errored fallback={<AppError />}>
        <Loading>
          <Show when={user()} fallback={<Login />}>
            {(authUser) => (
              <AuthProvider
                user={authUser}
                refetch={refetch}
                logout={handleLogout}
              >
                {props.children}
              </AuthProvider>
            )}
          </Show>
        </Loading>
      </Errored>
      <Toaster />
    </LocaleProvider>
  );
}

export default App;
