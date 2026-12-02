import type Database from 'better-sqlite3';

export interface CategoryInfo {
  id: number;
  name: string;
  kind: 'need' | 'want' | 'saving';
}

export interface LearnedRule {
  keyword: string;
  category_id: number;
  hits: number;
}

const KEYWORD_CATEGORY_MAP: Array<[string, string[]]> = [
  ['Rent', ['rent', 'landlord', 'apartment', 'lease', 'housing', 'dha rent', 'bahria rent']],
  [
    'Utilities',
    [
      'electric',
      'electricity',
      'water',
      'gas',
      'internet',
      'wifi',
      'fiber',
      'phone bill',
      'mobile bill',
      'k-electric',
      'kelectric',
      'lesco',
      'iesco',
      'wapda',
      'sngpl',
      'ssgc',
      'ptcl',
      'nayatel',
      'stormfiber',
      'zong',
      'jazz',
      'telenor',
      'ufone',
      'at&t',
      'verizon',
      'comcast',
    ],
  ],
  [
    'Groceries',
    [
      'grocery',
      'groceries',
      'supermarket',
      'walmart',
      'trader joe',
      'whole foods',
      'aldi',
      'costco',
      'kroger',
      'imtiaz',
      'al-fatah',
      'alfatah',
      'metro cash',
      'carrefour',
      'naheed',
      'jalal sons',
      'sabzi',
      'milk',
      'bakery',
      'bread',
      'eggs',
    ],
  ],
  [
    'Transport',
    [
      'uber',
      'lyft',
      'careem',
      'indrive',
      'yango',
      'bykea',
      'taxi',
      'cab',
      'metro',
      'bus',
      'train',
      'fuel',
      'petrol',
      'gas station',
      'shell',
      'pso',
      'total parco',
      'caltex',
      'parking',
      'toll',
      'm-tag',
    ],
  ],
  [
    'Health',
    [
      'pharmacy',
      'doctor',
      'clinic',
      'hospital',
      'dental',
      'medicine',
      'medical',
      'chughtai',
      'shaukat khanum',
      'aga khan',
      'd.watson',
      'dwatson',
      'servis health',
      'cvs',
      'walgreens',
      'gym',
      'fitness',
    ],
  ],
  [
    'Education',
    [
      'tuition',
      'school',
      'university',
      'college',
      'course',
      'udemy',
      'coursera',
      'books',
      'bookshop',
      'readings',
      'stationery',
      'exam fee',
    ],
  ],
  [
    'Food Delivery',
    [
      'doordash',
      'ubereats',
      'uber eats',
      'grubhub',
      'deliveroo',
      'foodpanda',
      'cheetay',
      'delivery',
      'postmates',
    ],
  ],
  [
    'Dining Out',
    [
      'restaurant',
      'cafe',
      'coffee',
      'starbucks',
      'chai',
      'dhaba',
      'quetta',
      'lunch',
      'dinner',
      'breakfast',
      'biryani',
      'pizza',
      'burger',
      'kfc',
      'mcdonald',
      'subway',
      'gloria jean',
      'second cup',
      'tea',
      'snack',
      'bistro',
      'chipotle',
    ],
  ],
  [
    'Subscriptions',
    [
      'netflix',
      'spotify',
      'hulu',
      'disney',
      'apple music',
      'youtube premium',
      'icloud',
      'dropbox',
      'clouddrive',
      'amazon prime',
      'adobe',
      'chatgpt',
      'patreon',
      'substack',
      'subscription',
      'membership',
      'playstation',
      'xbox',
    ],
  ],
  [
    'Entertainment',
    [
      'cinema',
      'movie',
      'theater',
      'concert',
      'game',
      'steam',
      'bowling',
      'cinepax',
      'nueplex',
      'arcade',
      'ticket',
    ],
  ],
  [
    'Shopping',
    [
      'amazon',
      'daraz',
      'target',
      'zara',
      'h&m',
      'khaadi',
      'j.',
      'junaid jamshed',
      'gul ahmed',
      'sapphire',
      'outfitters',
      'nike',
      'adidas',
      'mall',
      'electronics',
      'clothes',
      'shoes',
      'temu',
      'aliexpress',
    ],
  ],
  [
    'Travel',
    [
      'flight',
      'airline',
      'hotel',
      'airbnb',
      'booking.com',
      'pia',
      'airblue',
      'serene air',
      'emirates',
      'qatar airways',
      'daewoo',
      'faisal movers',
      'trip',
      'vacation',
    ],
  ],
  [
    'Personal Care',
    [
      'salon',
      'barber',
      'haircut',
      'spa',
      'skincare',
      'cosmetics',
      'sephora',
      'grooming',
      'perfume',
    ],
  ],
];

export function normalizeKeyword(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s.&'-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function autoCategorize(
  merchant: string,
  note: string,
  categories: CategoryInfo[],
  learnedRules: LearnedRule[] = []
): CategoryInfo | null {
  const haystack = normalizeKeyword(`${merchant} ${note}`);
  if (!haystack) {
    return categories.find((c) => c.name === 'Other') || categories[0] || null;
  }

  // 1. Check user's learned rules first (highest hits / longest keyword priority)
  const sortedRules = [...learnedRules].sort(
    (a, b) => b.hits - a.hits || b.keyword.length - a.keyword.length
  );
  for (const rule of sortedRules) {
    const kw = normalizeKeyword(rule.keyword);
    if (kw && haystack.includes(kw)) {
      const cat = categories.find((c) => c.id === rule.category_id);
      if (cat) return cat;
    }
  }

  // 2. Check built-in keyword rules
  for (const [catName, keywords] of KEYWORD_CATEGORY_MAP) {
    for (const kw of keywords) {
      if (haystack.includes(kw)) {
        const cat = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
        if (cat) return cat;
      }
    }
  }

  return categories.find((c) => c.name === 'Other') || categories[0] || null;
}

export function learnCategorizationRule(
  db: Database.Database,
  userId: number,
  merchant: string,
  categoryId: number
): void {
  const kw = normalizeKeyword(merchant);
  if (!kw || kw.length < 2) return;

  const existing = db
    .prepare('SELECT id, category_id, hits FROM categorization_rules WHERE user_id = ? AND keyword = ?')
    .get(userId, kw) as { id: number; category_id: number; hits: number } | undefined;

  if (existing) {
    if (existing.category_id === categoryId) {
      db.prepare('UPDATE categorization_rules SET hits = hits + 1 WHERE id = ?').run(existing.id);
    } else {
      db.prepare('UPDATE categorization_rules SET category_id = ?, hits = 1 WHERE id = ?').run(
        categoryId,
        existing.id
      );
    }
  } else {
    db.prepare(
      'INSERT INTO categorization_rules (user_id, keyword, category_id, hits) VALUES (?, ?, ?, 1)'
    ).run(userId, kw, categoryId);
  }
}

export interface ParsedVoiceExpense {
  amount: number | null;
  merchant: string;
  note: string;
  category_id: number | null;
  category_name: string | null;
}

export function parseVoiceExpense(
  transcript: string,
  categories: CategoryInfo[],
  learnedRules: LearnedRule[] = []
): ParsedVoiceExpense {
  const cleaned = transcript.trim();
  // Match numbers like 500, 1,200, 45.50
  const amountMatch = cleaned.match(/(?:rs\.?|pkr|usd|eur|gbp|aed|sar|\$|€|£|₨)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)/i);
  const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : null;

  // Strip currency and common filler phrases to isolate merchant/note
  let itemText = cleaned
    .replace(/(?:i\s+)?(?:spent|paid|bought|ordered|got)\s+/gi, '')
    .replace(/(?:rs\.?|pkr|usd|eur|gbp|aed|sar|\$|€|£|₨)\s*\d+(?:,\d{3})*(?:\.\d{1,2})?/gi, '')
    .replace(/\d+(?:,\d{3})*(?:\.\d{1,2})?\s*(?:rs\.?|rupees|pkr|dollars|usd|bucks|eur|pounds)?/gi, '')
    .replace(/^\s*(?:on|for|at|from)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!itemText) {
    itemText = 'Voice Expense';
  }

  const merchant = itemText
    .split(' ')
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  const guessed = autoCategorize(merchant, cleaned, categories, learnedRules);

  return {
    amount: amount && Number.isFinite(amount) && amount > 0 ? amount : null,
    merchant,
    note: cleaned,
    category_id: guessed ? guessed.id : null,
    category_name: guessed ? guessed.name : null,
  };
}
