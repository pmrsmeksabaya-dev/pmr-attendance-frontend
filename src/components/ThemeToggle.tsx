'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const THEME_STORAGE_KEY = 'pmr_theme';
const THEME_EVENT = 'pmr-theme-change';

function applyThemeClass(isDark: boolean) {
  const root = document.documentElement;
  if (isDark) {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  }
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    const syncFromStorage = () => {
      try {
        const isDark = localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
        setDark(isDark);
        applyThemeClass(isDark);
      } catch {
        // Abaikan jika akses localStorage dibatasi
      }
    };

    syncFromStorage();

    // Jaga agar class="dark" pada <html> tidak hilang saat Next.js re-render
    const observer = new MutationObserver(() => {
      try {
        const shouldBeDark = localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
        const hasDarkClass = document.documentElement.classList.contains('dark');
        if (shouldBeDark !== hasDarkClass) {
          applyThemeClass(shouldBeDark);
        }
        setDark(shouldBeDark);
      } catch {
        // Abaikan
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    window.addEventListener(THEME_EVENT, syncFromStorage);
    window.addEventListener('storage', syncFromStorage);

    return () => {
      observer.disconnect();
      window.removeEventListener(THEME_EVENT, syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const toggle = () => {
    setDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {
        // Abaikan
      }
      applyThemeClass(next);
      window.dispatchEvent(new Event(THEME_EVENT));
      return next;
    });
  };

  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        className={`w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 ${className}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Beralih ke Tema Terang' : 'Beralih ke Tema Gelap'}
      title={dark ? 'Beralih ke Tema Terang' : 'Beralih ke Tema Gelap'}
      className={`p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 hover:border-[#D32F2F] dark:hover:border-red-500 hover:text-[#D32F2F] transition cursor-pointer ${className}`}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}