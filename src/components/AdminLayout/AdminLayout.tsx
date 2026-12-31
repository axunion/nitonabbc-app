import { ArrowLeft, FileText, Users } from "@lucide/solid";
import type { RouteSectionProps } from "@solidjs/router";
import { createSignal, Loading, Show } from "solid-js";
import { Redirect } from "@/components/Redirect";
import { useAuth } from "@/store/AuthContext.tsx";
import { useLocale } from "@/store/LocaleContext.tsx";
import styles from "./AdminLayout.module.css";

const ICON_SIZE = 20;
const ICON_STROKE = 1.5;

export function AdminLayout(props: RouteSectionProps) {
  const { user } = useAuth();
  const { t } = useLocale();
  const [scrolled, setScrolled] = createSignal(false);

  return (
    <Show when={user().role === "admin"} fallback={<Redirect href="/" />}>
      <div class={styles.layout}>
        <aside class={styles.sidebar}>
          <div class={styles.brand}>
            <span class={styles.brandName}>{t("common.churchName")}</span>
            <span class={styles.brandLabel}>{t("admin.title")}</span>
          </div>
          <nav class={styles.nav}>
            <a
              href="/admin/members"
              class={styles.navLink}
              aria-label={t("admin.members")}
            >
              <Users size={ICON_SIZE} stroke-width={ICON_STROKE} />
              <span class={styles.navText}>{t("admin.members")}</span>
            </a>
            <a
              href="/admin/bulletin-template"
              class={styles.navLink}
              aria-label={t("admin.bulletinTemplate")}
            >
              <FileText size={ICON_SIZE} stroke-width={ICON_STROKE} />
              <span class={styles.navText}>{t("admin.bulletinTemplate")}</span>
            </a>
          </nav>
          <div class={styles.sidebarFooter}>
            <a href="/" class={styles.footerLink} aria-label={t("admin.back")}>
              <ArrowLeft size={ICON_SIZE} stroke-width={ICON_STROKE} />
              <span class={styles.navText}>{t("admin.back")}</span>
            </a>
          </div>
        </aside>
        <div class={styles.mainArea}>
          <header
            class={[styles.header, { [styles.headerScrolled]: scrolled() }]}
          >
            <span class={styles.headerTitle}>{t("common.churchName")}</span>
            <span class={styles.userName}>{user().name}</span>
          </header>
          <main
            class={styles.content}
            onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
          >
            <Loading>{props.children}</Loading>
          </main>
        </div>
      </div>
    </Show>
  );
}
