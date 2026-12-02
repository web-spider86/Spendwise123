export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  usdRate: number; // approximate units per 1 USD for optional conversion
}

export const PRIORITY_CURRENCIES: CurrencyOption[] = [
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs', usdRate: 278.5 },
  { code: 'USD', name: 'US Dollar', symbol: '$', usdRate: 1 },
  { code: 'EUR', name: 'Euro', symbol: '€', usdRate: 0.92 },
  { code: 'GBP', name: 'British Pound', symbol: '£', usdRate: 0.79 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', usdRate: 3.67 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', usdRate: 3.75 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', usdRate: 1.39 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', usdRate: 1.53 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', usdRate: 84.4 },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', usdRate: 3.64 },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', usdRate: 0.31 },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', usdRate: 0.385 },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BHD', usdRate: 0.377 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', usdRate: 34.6 },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', usdRate: 4.45 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', usdRate: 1.34 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', usdRate: 154 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', usdRate: 7.24 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', usdRate: 0.88 },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', usdRate: 119.5 },
];

const FALLBACK_CODES = [
  'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AWG', 'AZN', 'BAM', 'BBD', 'BGN', 'BIF', 'BMD', 'BND', 'BOB',
  'BRL', 'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CDF', 'CLP', 'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK',
  'DOP', 'DZD', 'EGP', 'ERN', 'ETB', 'FJD', 'FKP', 'GEL', 'GHS', 'GIP', 'GMD', 'GNF', 'GTQ', 'GYD', 'HKD',
  'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'KES', 'KGS', 'KHR', 'KMF', 'KRW',
  'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL', 'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP',
  'MRU', 'MUR', 'MVR', 'MWK', 'MXN', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR', 'NZD', 'PAB', 'PEN', 'PGK',
  'PHP', 'PLN', 'PYG', 'RON', 'RSD', 'RUB', 'RWF', 'SBD', 'SCR', 'SDG', 'SEK', 'SHP', 'SLE', 'SOS', 'SRD',
  'SSP', 'STN', 'SYP', 'SZL', 'THB', 'TJS', 'TMT', 'TND', 'TOP', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX', 'UYU',
  'UZS', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XOF', 'XPF', 'YER', 'ZAR', 'ZMW',
];

let cachedCurrencies: CurrencyOption[] | null = null;

export function getAllCurrencies(): CurrencyOption[] {
  if (cachedCurrencies) return cachedCurrencies;

  const priorityMap = new Map(PRIORITY_CURRENCIES.map((c) => [c.code, c]));
  let codes: string[] = [];

  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (typeof intl.supportedValuesOf === 'function') {
      codes = intl.supportedValuesOf('currency');
    }
  } catch {
    codes = [];
  }

  if (codes.length === 0) {
    codes = [...PRIORITY_CURRENCIES.map((c) => c.code), ...FALLBACK_CODES];
  }

  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });
  } catch {
    displayNames = null;
  }

  const allSet = new Set([...PRIORITY_CURRENCIES.map((c) => c.code), ...codes]);
  const list: CurrencyOption[] = [];

  for (const code of allSet) {
    const known = priorityMap.get(code);
    if (known) {
      list.push(known);
      continue;
    }
    const name = displayNames?.of(code) || code;
    let symbol = code;
    try {
      const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code }).formatToParts(0);
      symbol = parts.find((p) => p.type === 'currency')?.value || code;
    } catch {
      symbol = code;
    }
    list.push({ code, name, symbol, usdRate: 1 });
  }

  cachedCurrencies = list;
  return list;
}

export function getCurrencySymbol(code: string): string {
  const upper = (code || 'PKR').toUpperCase();
  if (upper === 'PKR') return 'Rs';
  const found = getAllCurrencies().find((c) => c.code === upper);
  return found?.symbol || upper;
}

export function formatMoney(amount: number, currencyCode = 'PKR', compact = false): string {
  const code = (currencyCode || 'PKR').toUpperCase();
  const safeVal = Number.isFinite(amount) ? amount : 0;

  if (code === 'PKR') {
    const abs = Math.abs(safeVal);
    const sign = safeVal < 0 ? '-' : '';
    if (compact && abs >= 1_000_000) {
      return `${sign}Rs ${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (compact && abs >= 10_000) {
      return `${sign}Rs ${(abs / 1_000).toFixed(1)}K`;
    }
    const hasFraction = Math.abs(abs - Math.round(abs)) > 0.005;
    const formatted = new Intl.NumberFormat('en-PK', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(abs);
    return `${sign}Rs ${formatted}`;
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      notation: compact && Math.abs(safeVal) >= 10_000 ? 'compact' : 'standard',
      maximumFractionDigits: ['JPY', 'KRW', 'VND', 'IDR'].includes(code) ? 0 : 2,
    }).format(safeVal);
  } catch {
    return `${code} ${safeVal.toFixed(2)}`;
  }
}

export function estimateConversionRate(fromCode: string, toCode: string): number | null {
  const from = PRIORITY_CURRENCIES.find((c) => c.code === fromCode.toUpperCase());
  const to = PRIORITY_CURRENCIES.find((c) => c.code === toCode.toUpperCase());
  if (!from || !to) return null;
  return Number((to.usdRate / from.usdRate).toFixed(4));
}
