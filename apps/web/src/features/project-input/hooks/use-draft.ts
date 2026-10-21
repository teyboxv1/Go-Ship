'use client';
import { useEffect, useRef } from 'react';

/** Autosaves a draft to localStorage so text is never lost on refresh. Fails silently if storage is blocked. */
export function useDraft<T>(key: string, value: T, restore: (v: T) => void) {
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = localStorage.getItem(key);
      if (raw) restore(JSON.parse(raw) as T);
    } catch {
      /* storage unavailable */
    }
  }, [key, restore]);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* ignore */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [key, value]);
  return () => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  };
}
