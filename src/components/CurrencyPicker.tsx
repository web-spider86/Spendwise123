import React, { useMemo, useState } from 'react';
import { Globe, Search } from 'lucide-react';
import { getAllCurrencies, PRIORITY_CURRENCIES } from '../utils/currencies';

interface CurrencyPickerProps {
  value: string;
  onChange: (code: string) => void;
  compact?: boolean;
}

export const CurrencyPicker: React.FC<CurrencyPickerProps> = ({ value, onChange, compact = false }) => {
  const [query, setQuery] = useState('');
  const [customCode, setCustomCode] = useState('');
  const allCurrencies = useMemo(() => getAllCurrencies(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCurrencies;
    return allCurrencies.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [allCurrencies, query]);

  return (
    <div className="space-y-3">
      {/* Quick Pakistan & Global Pills */}
      <div className="flex flex-wrap gap-1.5">
        {PRIORITY_CURRENCIES.slice(0, compact ? 6 : 10).map((c) => {
          const active = value.toUpperCase() === c.code;
          return (
            <button
              key={c.code}
              type="button"
              onClick={() => onChange(c.code)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'sw-btn-primary border-transparent shadow-sm'
                  : 'sw-surface-alt sw-border hover:opacity-80'
              }`}
            >
              {c.code} ({c.symbol})
            </button>
          );
        })}
      </div>

      {/* Searchable full world list */}
      <div className="relative">
        <Search className="w-4 h-4 sw-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any currency (e.g. PKR, USD, AED, SAR, GBP, JPY...)"
          className="w-full rounded-xl border sw-border sw-surface-alt pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
        />
      </div>

      <div className="max-h-44 overflow-y-auto rounded-xl border sw-border divide-y sw-border">
        {filtered.map((c) => {
          const active = value.toUpperCase() === c.code;
          return (
            <button
              key={c.code}
              type="button"
              onClick={() => onChange(c.code)}
              className={`w-full flex items-center justify-between px-3 py-2 text-left text-sm transition cursor-pointer ${
                active ? 'bg-teal-600/12 font-semibold' : 'hover:opacity-80'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="font-mono-num text-xs font-bold w-10 shrink-0">{c.code}</span>
                <span className="truncate">{c.name}</span>
              </span>
              <span className="font-mono-num text-xs sw-muted shrink-0 ml-2">{c.symbol}</span>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div className="p-3 text-xs sw-muted flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Globe className="w-4 h-4" /> Not in list? Set custom 3-letter ISO code:
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={5}
                value={customCode || query.toUpperCase().slice(0, 5)}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                className="w-20 rounded-lg border sw-border px-2 py-1 text-xs font-mono-num uppercase"
                placeholder="XYZ"
              />
              <button
                type="button"
                onClick={() => {
                  const code = (customCode || query).trim().toUpperCase().slice(0, 5);
                  if (code.length >= 3) onChange(code);
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold sw-btn-primary cursor-pointer"
              >
                Use
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
