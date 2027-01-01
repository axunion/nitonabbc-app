import { useSearchParams } from "@solidjs/router";
import { Show } from "solid-js";
import { useLocale } from "@/store/LocaleContext.tsx";
import { isLineBrowser } from "@/utils/platform.ts";
import styles from "./Login.module.css";

// Keys must match the ?error= values redirected from server/routes/auth.ts
// and server/routes/invite.ts.
const ERROR_MESSAGE_KEYS = {
  invalid_invite: "login.errorInvalidInvite",
  invite_used: "login.errorInviteUsed",
  line_already_linked: "login.errorLineAlreadyLinked",
  not_registered: "login.errorNotRegistered",
  auth_failed: "login.errorAuthFailed",
  state_mismatch: "login.errorStateMismatch",
  invite_interrupted: "login.errorInviteInterrupted",
} as const;

export function Login() {
  const { t } = useLocale();
  const [searchParams] = useSearchParams<{ error?: string }>();

  const errorKey = () => {
    const error = searchParams.error;
    return error && Object.hasOwn(ERROR_MESSAGE_KEYS, error)
      ? ERROR_MESSAGE_KEYS[error as keyof typeof ERROR_MESSAGE_KEYS]
      : undefined;
  };

  // LINE's browser keeps auto login on: there a mismatch is mostly a timeout, and
  // turning it off can ask for an email address and password
  const loginHref = () =>
    searchParams.error === "state_mismatch" && !isLineBrowser()
      ? "/api/auth/login?auto=off"
      : "/api/auth/login";

  return (
    <div class={styles.container}>
      <div class={styles.card}>
        <h1 class={styles.title}>{t("common.churchName")}</h1>
        <p class={styles.subtitle}>{t("login.subtitle")}</p>
        {/* Stays on screen (not a toast) so it can be read slowly or shown to an admin */}
        <Show when={errorKey()}>
          {(key) => (
            <p class={styles.error} role="alert">
              {t(key())}
            </p>
          )}
        </Show>
        {/* The button cannot finish a registration; only the invite link can */}
        <Show when={searchParams.error !== "invite_interrupted"}>
          {/* rel="external" keeps the router from handling this server route */}
          <a href={loginHref()} rel="external" class={styles.lineButton}>
            <svg
              class={styles.lineLogo}
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M19.365 9.863c.349 0 .63.285.63.63 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"
              />
            </svg>
            {t("login.lineLogin")}
          </a>
        </Show>
      </div>
    </div>
  );
}
