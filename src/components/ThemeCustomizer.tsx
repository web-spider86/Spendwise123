import React from 'react';
import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { CREATIVE_PALETTES, useApp } from '../context/AppContext';
import type { ThemeMode } from '../types';

const ACCENT_SWATCHES = [
  '#0f766e', // Emerald Teal
  '#2563eb', // Royal Blue
  '#4338ca', // Studio Indigo
  '#d97706', // Warm Amber
  '#e11d48', // Crimson Rose
  '#7c3aed', // Violet
  '#059669', // Pakistan Emerald
];

export const ThemeCustomizer: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { user, updateThemeQuick } = useApp();
  const currentTheme: ThemeMode = user?.theme || 'system';
  const currentPalette = user?.creative_palette || 'emerald-bazaar';
  const currentAccent = user?.accent_color || '#0f766e';

  const modes: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'Light', icon: <Sun className="w-4 h-4" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" /> },
    { id: 'creative', label: 'Creative', icon: <Palette className="w-4 h-4" /> },
    { id: 'system', label: 'System', icon: <Monitor className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {modes.map((m) => {
          const active = currentTheme === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => updateThemeQuick(m.id, currentPalette, currentAccent)}
              className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium border transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'sw-btn-primary border-transparent shadow-sm'
                  : 'sw-surface-alt sw-border hover:opacity-85'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {currentTheme === 'creative' && (
        <div className="space-y-2">
          <div className="text-xs font-semibold sw-muted">Creative Studio Palettes</div>
          <div className="grid grid-cols-2 gap-2">
            {CREATIVE_PALETTES.map((p) => {
              const active = currentPalette === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateThemeQuick('creative', p.id, p.accent)}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    active ? 'ring-2 ring-offset-1 ring-teal-500 sw-border' : 'sw-border hover:opacity-85'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-lg shrink-0 border border-black/10 flex items-center justify-center"
                    style={{ backgroundColor: p.bg }}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.accent }} />
                  </span>
                  <span className="text-xs font-semibold truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!compact && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold sw-muted">Custom Accent Color</span>
            <span className="font-mono-num text-xs sw-muted">{currentAccent}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Select accent ${hex}`}
                onClick={() => updateThemeQuick(currentTheme, currentPalette, hex)}
                className={`w-8 h-8 rounded-full border-2 transition cursor-pointer ${
                  currentAccent.toLowerCase() === hex.toLowerCase()
                    ? 'scale-110 border-slate-900 dark:border-white'
                    : 'border-transparent hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label className="flex items-center gap-1.5 text-xs sw-muted cursor-pointer ml-1">
              <span>Custom:</span>
              <input
                type="color"
                value={currentAccent}
                onChange={(e) => updateThemeQuick(currentTheme, currentPalette, e.target.value)}
                className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
