import React, { useState } from 'react';
import {
  BarChart3,
  Bot,
  CreditCard,
  FileSpreadsheet,
  Heart,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  Palette,
  PiggyBank,
  Plus,
  Receipt,
  Settings,
  Sliders,
  Sun,
  Target,
  X,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useTranslation } from '../i18n/en';
import type { ThemeMode } from '../types';
import { AddExpenseSheet } from './AddExpenseSheet';
import { ChatDrawer } from './ChatDrawer';
import { PinLockOverlay } from './PinLockOverlay';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, openAddSheet, openChat, updateThemeQuick, logout, toasts, dismissToast } = useApp();
  const t = useTranslation();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { to: '/', label: t.nav.dashboard, icon: LayoutDashboard },
    { to: '/expenses', label: t.nav.expenses, icon: Receipt },
    { to: '/insights', label: t.nav.insights, icon: Lightbulb },
    { to: '/simulator', label: t.nav.simulator, icon: Sliders },
    { to: '/budgets', label: t.nav.budgets, icon: CreditCard },
    { to: '/goals', label: t.nav.goals, icon: Target },
    { to: '/wishlist', label: t.nav.wishlist, icon: Heart },
    { to: '/reports', label: t.nav.reports, icon: FileSpreadsheet },
    { to: '/chat', label: t.nav.chat, icon: Bot },
    { to: '/settings', label: t.nav.settings, icon: Settings },
  ];

  const currentNav = navItems.find((n) => n.to === location.pathname) || navItems[0];

  const cycleTheme = () => {
    const order: ThemeMode[] = ['light', 'dark', 'creative'];
    const idx = order.indexOf((user?.theme as ThemeMode) || 'light');
    const next = order[(idx + 1) % order.length];
    updateThemeQuick(next);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 sw-card border-r sw-border z-30">
        <div className="px-5 py-5 border-b sw-border flex items-center justify-between">
          <NavLink to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-xl sw-btn-primary flex items-center justify-center">
              <PiggyBank className="w-4 h-4" />
            </span>
            <span className="text-lg font-extrabold tracking-tight">{t.appName}</span>
          </NavLink>
          <button
            type="button"
            onClick={cycleTheme}
            title={`Theme: ${user?.theme || 'system'} (click to switch Light / Dark / Creative)`}
            className="w-8 h-8 rounded-lg sw-surface-alt flex items-center justify-center hover:opacity-80 cursor-pointer"
          >
            {user?.theme === 'dark' ? (
              <Moon className="w-4 h-4" />
            ) : user?.theme === 'creative' ? (
              <Palette className="w-4 h-4" />
            ) : (
              <Sun className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition whitespace-nowrap ${
                    isActive
                      ? 'sw-btn-primary shadow-xs'
                      : 'sw-muted hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t sw-border space-y-2.5">
          <PWAInstallButton />
          <div className="px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user?.name}</div>
              <div className="text-[11px] sw-muted truncate">
                {user?.currency} · {user?.plan === 'premium' ? 'Premium' : 'Free'}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title={t.actions.signOut}
              className="p-2 rounded-lg sw-surface-alt sw-muted hover:text-rose-500 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Header */}
        <header className="sticky top-0 z-20 sw-card border-b sw-border backdrop-blur-md px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden w-7 h-7 rounded-lg sw-btn-primary flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
            <h1 className="text-base sm:text-lg font-bold truncate">{currentNav.label}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cycleTheme}
              aria-label="Switch theme"
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl sw-surface-alt flex items-center justify-center cursor-pointer"
            >
              {user?.theme === 'dark' ? (
                <Moon className="w-4 h-4" />
              ) : user?.theme === 'creative' ? (
                <Palette className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={openChat}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3 py-2 text-xs font-semibold hover:opacity-85 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              {t.actions.askAdvisor}
            </button>
            <button
              type="button"
              onClick={openAddSheet}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold sw-btn-primary transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.actions.logExpense}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 sw-card border-t sw-border grid grid-cols-5 h-16 items-center px-1">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-teal-600 dark:text-teal-400 font-semibold' : 'sw-muted'
            }`
          }
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/expenses"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-teal-600 dark:text-teal-400 font-semibold' : 'sw-muted'
            }`
          }
        >
          <Receipt className="w-5 h-5 mb-0.5" />
          <span>Expenses</span>
        </NavLink>
        <button
          type="button"
          onClick={openAddSheet}
          aria-label="Log Expense"
          className="flex items-center justify-center mx-auto w-11 h-11 rounded-2xl sw-btn-primary shadow-md cursor-pointer"
        >
          <Plus className="w-5 h-5" />
        </button>
        <NavLink
          to="/insights"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-teal-600 dark:text-teal-400 font-semibold' : 'sw-muted'
            }`
          }
        >
          <Lightbulb className="w-5 h-5 mb-0.5" />
          <span>Insights</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium sw-muted cursor-pointer"
        >
          <Menu className="w-5 h-5 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end">
          <div className="w-full rounded-t-3xl sw-card p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-base font-bold">All Tools & Settings</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-xl sw-surface-alt flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2.5 p-3 rounded-xl border sw-border sw-surface-alt text-sm font-medium"
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
            <PWAInstallButton />
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 py-2.5 text-sm font-semibold text-rose-500"
            >
              <LogOut className="w-4 h-4" /> {t.actions.signOut}
            </button>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg border ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-500'
                : toast.type === 'success'
                ? 'bg-emerald-700 text-white border-emerald-600'
                : 'sw-card sw-border'
            }`}
          >
            <span>{toast.message}</span>
            <button type="button" onClick={() => dismissToast(toast.id)} className="opacity-80 hover:opacity-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <AddExpenseSheet />
      <ChatDrawer />
      <PinLockOverlay />
      <OfflineIndicator />
    </div>
  );
};
