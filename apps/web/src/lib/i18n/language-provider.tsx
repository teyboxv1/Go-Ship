'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { dictionary, type Dict, type Lang } from './dictionary';

const LangContext = createContext<{ lang: Lang; t: Dict; setLang: (l: Lang) => void }>({
  lang: 'en',
  t: dictionary.en,
  setLang: () => {},
});

/** UI language (cookie-backed so the server renders the right dir). Never changes user content. */
export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    document.cookie = `gs_lang=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  return (
    <LangContext.Provider value={{ lang, t: dictionary[lang], setLang }}>
      {children}
    </LangContext.Provider>
  );
}

export const useI18n = () => useContext(LangContext);
