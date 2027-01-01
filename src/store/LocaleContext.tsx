import type { Flatten, Translator } from "@solid-primitives/i18n";
import { flatten, resolveTemplate, translator } from "@solid-primitives/i18n";
import type { JSX } from "@solidjs/web";
import {
  type Accessor,
  createContext,
  createSignal,
  useContext,
} from "solid-js";
import type { Dictionary, Locale } from "@/locales/index.ts";
import { ja } from "@/locales/ja.ts";

const STORAGE_KEY = "locale";

function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "ja" || stored === "en") return stored;
  return navigator.language.startsWith("en") ? "en" : "ja";
}

async function loadDictionary(locale: Locale): Promise<Dictionary> {
  if (locale === "ja") return ja;
  const { en } = await import("@/locales/en.ts");
  return en;
}

type LocaleContextValue = {
  t: Translator<Flatten<Dictionary>>;
  locale: Accessor<Locale>;
  setLocale: (l: Locale) => void;
};

const LocaleContext = createContext<LocaleContextValue>();

export function LocaleProvider(props: { children: JSX.Element }) {
  const initialLocale = detectLocale();
  const [locale, setLocaleSignal] = createSignal<Locale>(initialLocale);
  const [dict, setDict] = createSignal<Flatten<Dictionary>>(flatten(ja));

  function setLocale(l: Locale) {
    setLocaleSignal(l);
    localStorage.setItem(STORAGE_KEY, l);
    loadDictionary(l).then((d) => setDict(flatten(d)));
  }

  // Load initial dictionary if not Japanese
  if (initialLocale !== "ja") {
    loadDictionary(initialLocale).then((d) => setDict(flatten(d)));
  }

  const t = translator(() => dict(), resolveTemplate);

  return (
    <LocaleContext
      value={{
        t,
        locale,
        setLocale,
      }}
    >
      {props.children}
    </LocaleContext>
  );
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
