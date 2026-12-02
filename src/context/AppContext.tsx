import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AccountItem, CategoryItem, ThemeMode, UserProfile } from '../types';
import { apiFetch } from '../utils/api';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppContextValue {
  user: UserProfile | null;
  accounts: AccountItem[];
  categories: CategoryItem[];
  loading: boolean;
  isAddSheetOpen: boolean;
  isChatOpen: boolean;
  isPinLocked: boolean;
  toasts: ToastItem[];
  dataVersion: number;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  refreshAll: () => Promise<void>;
  notifyDataChanged: () => void;
  openAddSheet: () => void;
  closeAddSheet: () => void;
  openChat: () => void;
  closeChat: () => void;
  unlockPin: () => void;
  lockPin: () => void;
  pushToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: number) => void;
  applyThemeToDom: (theme: ThemeMode, palette?: string, accent?: string) => void;
  updateThemeQuick: (theme: ThemeMode, palette?: string, accent?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const CREATIVE_PALETTES = [
  { id: 'emerald-bazaar', name: 'Emerald Bazaar', bg: '#f7f6f1', accent: '#0f766e', isDark: false },
  { id: 'indigo-atelier', name: 'Indigo Atelier', bg: '#f4f5fb', accent: '#4338ca', isDark: false },
  { id: 'midnight-jade', name: 'Midnight Jade', bg: '#061513', accent: '#10b981', isDark: true },
  { id: 'saffron-dusk', name: 'Saffron Dusk', bg: '#171210', accent: '#ea580c', isDark: true },
] as const;

export function applyThemeClasses(theme: ThemeMode, palette = 'emerald-bazaar', accent = '') {
  const root = document.documentElement;
  root.classList.remove('dark', 'creative');
  root.removeAttribute('data-palette');
  root.style.removeProperty('--sw-accent');

  let resolvedDark = false;
  if (theme === 'dark') {
    root.classList.add('dark');
    resolvedDark = true;
  } else if (theme === 'system') {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (prefersDark) {
      root.classList.add('dark');
      resolvedDark = true;
    }
  } else if (theme === 'creative') {
    root.classList.add('creative');
    root.setAttribute('data-palette', palette || 'emerald-bazaar');
    const pMeta = CREATIVE_PALETTES.find((p) => p.id === palette);
    if (pMeta?.isDark) {
      root.classList.add('dark');
      resolvedDark = true;
    }
  }

  if (accent && /^#[0-9a-fA-F]{6}$/.test(accent)) {
    // Only override --sw-accent if customized away from default or in non-creative custom mode
    if (theme !== 'creative' || accent.toLowerCase() !== '#0f766e') {
      root.style.setProperty('--sw-accent', accent);
    }
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolvedDark ? '#0b1120' : accent || '#0f766e');
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dataVersion, setDataVersion] = useState(0);

  const pushToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyThemeToDom = useCallback((theme: ThemeMode, palette?: string, accent?: string) => {
    applyThemeClasses(theme, palette, accent);
    try {
      localStorage.setItem('spendwise_theme', JSON.stringify({ theme, palette, accent }));
    } catch {
      // ignore storage failure
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const meRes = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setUser(meRes.user);
      applyThemeToDom(meRes.user.theme, meRes.user.creative_palette, meRes.user.accent_color);
      if (meRes.user.has_pin && sessionStorage.getItem('sw_pin_unlocked') !== '1') {
        setIsPinLocked(true);
      }
      const [accRes, catRes] = await Promise.all([
        apiFetch<{ accounts: AccountItem[] }>('/api/accounts'),
        apiFetch<{ categories: CategoryItem[] }>('/api/categories'),
      ]);
      setAccounts(accRes.accounts);
      setCategories(catRes.categories);
    } catch {
      setUser(null);
      setAccounts([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [applyThemeToDom]);

  useEffect(() => {
    try {
      const cached = localStorage.getItem('spendwise_theme');
      if (cached) {
        const parsed = JSON.parse(cached) as { theme?: ThemeMode; palette?: string; accent?: string };
        applyThemeClasses(parsed.theme || 'system', parsed.palette, parsed.accent);
      } else {
        applyThemeClasses('system');
      }
    } catch {
      applyThemeClasses('system');
    }
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (user?.theme === 'system' || !user) {
        applyThemeClasses(user?.theme || 'system', user?.creative_palette, user?.accent_color);
      }
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [user]);

  const notifyDataChanged = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const updateThemeQuick = useCallback(
    async (theme: ThemeMode, palette?: string, accent?: string) => {
      const nextPalette = palette ?? user?.creative_palette ?? 'emerald-bazaar';
      const nextAccent = accent ?? user?.accent_color ?? '#0f766e';
      applyThemeToDom(theme, nextPalette, nextAccent);
      if (user) {
        try {
          const res = await apiFetch<{ user: UserProfile }>('/api/settings', {
            method: 'PATCH',
            body: JSON.stringify({
              theme,
              creative_palette: nextPalette,
              accent_color: nextAccent,
            }),
          });
          setUser(res.user);
        } catch (err) {
          pushToast(err instanceof Error ? err.message : 'Failed to save theme', 'error');
        }
      }
    },
    [applyThemeToDom, pushToast, user]
  );

  const unlockPin = useCallback(() => {
    sessionStorage.setItem('sw_pin_unlocked', '1');
    setIsPinLocked(false);
  }, []);

  const lockPin = useCallback(() => {
    sessionStorage.removeItem('sw_pin_unlocked');
    setIsPinLocked(true);
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    sessionStorage.removeItem('sw_pin_unlocked');
    setUser(null);
    setAccounts([]);
    setCategories([]);
    setIsPinLocked(false);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        accounts,
        categories,
        loading,
        isAddSheetOpen,
        isChatOpen,
        isPinLocked,
        toasts,
        dataVersion,
        setUser,
        refreshAll,
        notifyDataChanged,
        openAddSheet: () => setIsAddSheetOpen(true),
        closeAddSheet: () => setIsAddSheetOpen(false),
        openChat: () => setIsChatOpen(true),
        closeChat: () => setIsChatOpen(false),
        unlockPin,
        lockPin,
        pushToast,
        dismissToast,
        applyThemeToDom,
        updateThemeQuick,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
