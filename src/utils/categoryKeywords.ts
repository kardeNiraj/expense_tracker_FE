import { DEFAULT_CATEGORIES } from '../config';

const CUSTOM_CATEGORY_KEYWORDS_STORAGE_KEY = 'splitnest_custom_category_keywords';
const MAX_LOCAL_KEYWORDS_PER_CATEGORY = 60;

const STOP_WORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'from', 'into', 'onto', 'of',
    'in', 'on', 'at', 'to', 'by', 'as', 'is', 'was', 'are', 'were', 'be', 'been',
    'it', 'its', 'this', 'that', 'these', 'those', 'my', 'our', 'your', 'his', 'her',
    'their', 'me', 'we', 'you', 'they', 'i', 'paid', 'pay', 'spent', 'spend', 'bought',
    'buy', 'purchased', 'purchase', 'order', 'ordered', 'added', 'add', 'logged',
    'log', 'record', 'recorded', 'bill', 'bills', 'expense', 'expenses', 'payment',
    'payments', 'amount', 'total', 'cost', 'worth', 'price', 'rupees', 'rupee', 'inr',
    'bucks', 'rs', 'upi', 'cash', 'card', 'online', 'via', 'using', 'quick', 'iou',
    'lent', 'lend', 'loaned', 'borrowed', 'borrow', 'split', 'share', 'shared',
    'divided', 'personal', 'general', 'misc', 'miscellaneous', 'other', 'others', 'unclassified', 'item', 'items',
    'monthly', 'weekly', 'daily', 'today', 'yesterday', 'tomorrow', 'month', 'year',
    'week', 'day', 'jan', 'january', 'feb', 'february', 'mar', 'march', 'apr',
    'april', 'may', 'jun', 'june', 'jul', 'july', 'aug', 'august', 'sep', 'september',
    'oct', 'october', 'nov', 'november', 'dec', 'december', 'new', 'old', 'more',
    'less', 'etc', 'per', 'pcs', 'qty',
]);

const BUILTIN_CATEGORY_LOWER_SET = new Set(
    DEFAULT_CATEGORIES.map((c) => c.trim().toLowerCase())
);

function normalizeKeywordArray(rawKeywords: unknown, maxCount = MAX_LOCAL_KEYWORDS_PER_CATEGORY): string[] {
    if (!Array.isArray(rawKeywords)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of rawKeywords) {
        if (typeof item !== 'string') continue;
        const clean = item.trim().toLowerCase().replace(/\s+/g, ' ');
        if (clean.length < 2 || clean.length > 40) continue;
        if (/^\d+$/.test(clean) || STOP_WORDS.has(clean)) continue;
        if (seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
        if (out.length >= maxCount) break;
    }
    return out;
}

export function extractKeywordsFromText(rawText?: string | null): string[] {
    if (!rawText || typeof rawText !== 'string') return [];
    const cleaned = rawText
        .replace(/\(split:\s*[^)]+\)/gi, ' ')
        .replace(/[₹$€£]/g, ' ')
        .toLowerCase();

    const rawTokens = cleaned
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    const validTokens: string[] = [];
    for (const token of rawTokens) {
        if (/^\d+$/.test(token)) continue;
        if (token.length < 3 || token.length > 36) continue;
        if (STOP_WORDS.has(token)) continue;
        validTokens.push(token);
    }

    const keywords: string[] = [];
    const seen = new Set<string>();

    const segments = cleaned
        .split(/[^a-z0-9\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

    for (const seg of segments) {
        const words = seg.split(/\s+/).filter(Boolean);
        for (let i = 0; i < words.length - 1; i += 1) {
            const w1 = words[i];
            const w2 = words[i + 1];
            if (
                w1.length >= 3 &&
                w2.length >= 3 &&
                !/^\d+$/.test(w1) &&
                !/^\d+$/.test(w2) &&
                !STOP_WORDS.has(w1) &&
                !STOP_WORDS.has(w2)
            ) {
                const phrase = `${w1} ${w2}`;
                if (phrase.length <= 40 && !seen.has(phrase)) {
                    seen.add(phrase);
                    keywords.push(phrase);
                }
            }
        }
    }

    for (const token of validTokens) {
        if (!seen.has(token)) {
            seen.add(token);
            keywords.push(token);
        }
    }

    return keywords.slice(0, 20);
}

const customCategoryKeywordsMap = new Map<string, string[]>();
try {
    if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(CUSTOM_CATEGORY_KEYWORDS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            for (const [k, v] of Object.entries(parsed)) {
                const keyLower = k.trim().toLowerCase();
                const cleanList = normalizeKeywordArray(v);
                if (keyLower && cleanList.length > 0) {
                    customCategoryKeywordsMap.set(keyLower, cleanList);
                }
            }
        }
    }
} catch {
    // ignore storage read errors
}

function persistCustomCategoryKeywords(): void {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const serialized: Record<string, string[]> = {};
            for (const [k, v] of customCategoryKeywordsMap.entries()) {
                if (v.length > 0) serialized[k] = v;
            }
            window.localStorage.setItem(
                CUSTOM_CATEGORY_KEYWORDS_STORAGE_KEY,
                JSON.stringify(serialized)
            );
        }
    } catch {
        // ignore storage write errors
    }
}

export function setCustomCategoryKeywords(
    keywordsMap?: Record<string, string[] | null | undefined> | null,
    merge = true
): void {
    if (!keywordsMap || typeof keywordsMap !== 'object') return;
    if (!merge) {
        customCategoryKeywordsMap.clear();
    }
    for (const [rawCat, rawList] of Object.entries(keywordsMap)) {
        const keyLower = rawCat.trim().toLowerCase();
        if (!keyLower) continue;
        const incoming = normalizeKeywordArray(rawList);
        if (incoming.length === 0) continue;
        const prev = merge ? customCategoryKeywordsMap.get(keyLower) || [] : [];
        customCategoryKeywordsMap.set(
            keyLower,
            normalizeKeywordArray([...incoming, ...prev])
        );
    }
    persistCustomCategoryKeywords();
}

export function removeCustomCategoryKeywords(categoryName?: string | null): void {
    const clean = String(categoryName || '').trim().toLowerCase();
    if (!clean) return;
    if (customCategoryKeywordsMap.delete(clean)) {
        persistCustomCategoryKeywords();
    }
}

export function getCustomCategoryKeywords(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [k, v] of customCategoryKeywordsMap.entries()) {
        out[k] = [...v];
    }
    return out;
}

export function getCategoryLearnedKeywords(category?: string): string[] {
    const clean = (category || '').trim().toLowerCase();
    if (!clean) return [];
    return customCategoryKeywordsMap.get(clean) || [];
}

/**
 * Optimistically learns keywords from a newly created or updated expense/split locally
 * so immediate subsequent entries benefit without waiting for a refetch.
 */
export function learnLocalCategoryKeywords(category?: string | null, description?: string | null): void {
    const cleanCat = String(category || '').trim();
    const cleanDesc = String(description || '').trim();
    if (!cleanCat || !cleanDesc) return;
    const extracted = extractKeywordsFromText(cleanDesc);
    if (extracted.length === 0) return;

    const keyLower = cleanCat.toLowerCase();
    const prev = customCategoryKeywordsMap.get(keyLower) || [];
    const catTokens = extractKeywordsFromText(cleanCat);
    const merged = normalizeKeywordArray([...catTokens, ...extracted, ...prev]);
    customCategoryKeywordsMap.set(keyLower, merged);
    persistCustomCategoryKeywords();
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
    'Food & Dining': [
        'street food',
        'food & dining',
        'restaurant',
        'restaurants',
        'dining',
        'dhaba',
        'dhabas',
        'cafe',
        'cafes',
        'breakfast',
        'brunch',
        'lunch',
        'dinner',
        'supper',
        'meal',
        'meals',
        'momos',
        'momo',
        'maggi',
        'paratha',
        'parathas',
        'biryani',
        'thali',
        'roti',
        'naan',
        'paneer',
        'dosa',
        'idli',
        'poha',
        'chole',
        'pav bhaji',
        'vada pav',
        'chaat',
        'samosa',
        'pizza',
        'burger',
        'pasta',
        'sandwich',
        'shawarma',
        'noodles',
        'fried rice',
        'curry',
        'buffet',
        'bakery',
        'canteen',
        'tiffin',
        'food',
    ],
    'Beverages & Snacks': [
        'water bottle',
        'water bottles',
        'soft drink',
        'soft drinks',
        'cold drink',
        'cold drinks',
        'energy drink',
        'beverages & snacks',
        'beverage',
        'beverages',
        'refreshment',
        'refreshments',
        'drinks',
        'drink',
        'water',
        'bottle',
        'bottles',
        'tea',
        'chai',
        'coffee',
        'latte',
        'cappuccino',
        'espresso',
        'juice',
        'soda',
        'coke',
        'pepsi',
        'sprite',
        'lassi',
        'milkshake',
        'smoothie',
        'chips',
        'biscuit',
        'biscuits',
        'cookies',
        'namkeen',
        'snack',
        'snacks',
        'beer',
        'wine',
        'alcohol',
        'cocktail',
        'whiskey',
        'vodka',
        'rum',
        'bar',
    ],
    Accommodation: [
        'early check-in',
        'early checkin',
        'room upgrade',
        'room upgrades',
        'guest house',
        'night stay',
        'accommodation',
        'lodging',
        'homestay',
        'homestays',
        'check-in',
        'checkin',
        'checkout',
        'hotel',
        'hotels',
        'hostel',
        'hostels',
        'resort',
        'resorts',
        'airbnb',
        'zostel',
        'oyo',
        'lodge',
        'guesthouse',
        'cottage',
        'villa',
        'camp',
        'camping',
        'tent',
        'dorm',
        'dormitory',
        'room',
        'stay',
    ],
    Transportation: [
        'bus ticket',
        'bus tickets',
        'train ticket',
        'train tickets',
        'flight ticket',
        'flight tickets',
        'local cab',
        'local cabs',
        'bike rental',
        'bike rentals',
        'scooter rental',
        'scooty rental',
        'car rental',
        'e-rickshaw',
        'transportation',
        'transport',
        'commute',
        'bus',
        'taxi',
        'taxis',
        'cab',
        'cabs',
        'uber',
        'ola',
        'rapido',
        'auto',
        'rickshaw',
        'rental',
        'rentals',
        'parking',
        'toll',
        'tolls',
        'fastag',
        'flight',
        'train',
        'metro',
        'ferry',
        'shuttle',
        'fare',
        'transfer',
        'pickup',
        'drop',
        'volvo',
        'travel',
    ],
    Fuel: [
        'ev charging',
        'charging station',
        'petrol pump',
        'fuel pump',
        'full tank',
        'tank full',
        'fuel',
        'petrol',
        'diesel',
        'cng',
        'gasoline',
        'refuel',
        'ev',
    ],
    'Activities & Adventure': [
        'sightseeing entry fee',
        'sightseeing entry fees',
        'activities & adventure',
        'snow activities',
        'snow activity',
        'river rafting',
        'entry fee',
        'entry fees',
        'cable car',
        'zip line',
        'park entry',
        'horse riding',
        'yak ride',
        'paragliding',
        'sightseeing',
        'adventure',
        'activities',
        'activity',
        'tourism',
        'skiing',
        'ski',
        'rafting',
        'ropeway',
        'gondola',
        'snow',
        'trek',
        'trekking',
        'safari',
        'boating',
        'kayaking',
        'zipline',
        'bungee',
        'scuba',
        'snorkeling',
        'museum',
        'monument',
        'fort',
        'ticket',
    ],
    Shopping: [
        'local product',
        'local products',
        'handicraft',
        'handicrafts',
        'souvenir',
        'souvenirs',
        'shopping',
        'clothes',
        'clothing',
        'gifts',
        'gift',
        'jacket',
        'sweater',
        'hoodie',
        'shawl',
        'gloves',
        'shoes',
        't-shirt',
        'tshirt',
        'jeans',
        'merchandise',
        'emporium',
        'bazaar',
        'market',
        'mall',
        'keychain',
        'keepsake',
        'backpack',
        'perfume',
        'fragrance',
        'deodorant',
        'cosmetics',
        'skincare',
    ],
    'Groceries & Supplies': [
        'groceries & supplies',
        'd-mart',
        'dmart',
        'disposable items',
        'disposable item',
        'snacks in bulk',
        'packaged food',
        'bulk snacks',
        'paper plates',
        'paper cups',
        'wet wipes',
        'first aid',
        'groceries',
        'grocery',
        'supplies',
        'toiletries',
        'toiletry',
        'tissue',
        'tissues',
        'medicines',
        'medicine',
        'disposable',
        'disposables',
        'napkin',
        'napkins',
        'wipes',
        'sanitizer',
        'sunscreen',
        'soap',
        'shampoo',
        'toothpaste',
        'toothbrush',
        'pharmacy',
        'chemist',
        'supermarket',
        'kirana',
        'mart',
        'bulk',
        'milk',
        'bread',
        'eggs',
        'fruits',
    ],
    Entertainment: [
        'recreational events',
        'recreational event',
        'movie ticket',
        'movie tickets',
        'club entry',
        'entertainment',
        'recreational',
        'recreation',
        'nightclub',
        'movie',
        'movies',
        'cinema',
        'theatre',
        'theater',
        'pvr',
        'inox',
        'club',
        'disco',
        'dj',
        'party',
        'games',
        'game',
        'gaming',
        'bowling',
        'arcade',
        'billiards',
        'snooker',
        'concert',
        'comedy',
        'standup',
        'karaoke',
        'event',
        'events',
        'music',
        'show',
    ],
    Personal: [
        'personal medicines',
        'personal medicine',
        'individual purchases',
        'individual purchase',
        'personal services',
        'personal service',
        'dry cleaning',
        'dry clean',
        'sim card',
        'personal',
        'individual',
        'laundry',
        'ironing',
        'haircut',
        'salon',
        'barber',
        'spa',
        'massage',
        'grooming',
        'tailor',
        'recharge',
    ],
    Miscellaneous: [
        'unclassified small fees',
        'unclassified small fee',
        'unexpected charges',
        'unexpected charge',
        'incidental expenses',
        'incidental expense',
        'convenience fee',
        'processing fee',
        'service charge',
        'miscellaneous',
        'unclassified',
        'incidental',
        'incidentals',
        'unexpected',
        'small fees',
        'small fee',
        'late fee',
        'bank fee',
        'atm fee',
        'penalty',
        'porter',
        'coolie',
        'charge',
        'charges',
        'misc',
        'fees',
        'fee',
        'tip',
        'tips',
        'fine',
        'atm',
    ],
};

const CATEGORY_PRIORITY_ORDER = [
    'Personal',
    'Fuel',
    'Groceries & Supplies',
    'Beverages & Snacks',
    'Food & Dining',
    'Accommodation',
    'Transportation',
    'Entertainment',
    'Activities & Adventure',
    'Shopping',
    'Miscellaneous',
];

const CATEGORY_LEGACY_ALIASES: Record<string, string[]> = {
    'Food & Dining': ['food', 'dining'],
    'Beverages & Snacks': ['drinks', 'beverages', 'snacks', 'food'],
    Accommodation: ['stay', 'hotel'],
    Transportation: ['travel', 'transport'],
    Fuel: ['fuel', 'travel'],
    'Activities & Adventure': ['activities', 'activity', 'adventure'],
    Shopping: ['shopping'],
    'Groceries & Supplies': ['groceries', 'supplies', 'shopping'],
    Entertainment: ['entertainment', 'activities'],
    Personal: ['personal', 'misc'],
    Miscellaneous: ['misc', 'miscellaneous', 'general', 'other'],
};

function matchesKeyword(lowerDesc: string, keyword: string): boolean {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return regex.test(lowerDesc);
}

function resolveAvailableCategory(catName: string, availableCategories: string[]): string | null {
    const targetLower = catName.toLowerCase();
    const exact = availableCategories.find((c) => c.toLowerCase() === targetLower);
    if (exact) return exact;

    const partial = availableCategories.find(
        (c) => c.toLowerCase().includes(targetLower) || targetLower.includes(c.toLowerCase())
    );
    if (partial) return partial;

    const aliases = CATEGORY_LEGACY_ALIASES[catName] || [];
    for (const alias of aliases) {
        const aliasMatch = availableCategories.find(
            (c) =>
                c.toLowerCase() === alias ||
                c.toLowerCase().includes(alias) ||
                alias.includes(c.toLowerCase())
        );
        if (aliasMatch) return aliasMatch;
    }

    return null;
}

/**
 * Matches a description against cached learned keywords (from MongoDB + optimistic local cache),
 * custom category names/tokens, and static built-in rules.
 */
export function detectCategory(
    description: string,
    availableCategories: string[],
    learnedKeywordsOverride?: Record<string, string[]>
): string | null {
    if (!description.trim() || availableCategories.length === 0) return null;
    const lower = description.toLowerCase();

    let bestMatch: { resolvedName: string; specificity: number; priority: number } | null = null;

    // 1. Check learned keywords & category name tokens for all active categories
    for (const catName of availableCategories) {
        const catLower = catName.trim().toLowerCase();
        if (!catLower) continue;

        const isCustom = !BUILTIN_CATEGORY_LOWER_SET.has(catLower);
        const storedKeywords =
            learnedKeywordsOverride?.[catName] ||
            learnedKeywordsOverride?.[catLower] ||
            customCategoryKeywordsMap.get(catLower) ||
            [];

        const nameTokens = [
            ...(catLower.length >= 2 && !STOP_WORDS.has(catLower) ? [catLower] : []),
            ...extractKeywordsFromText(catLower),
        ];
        const candidateKeywords = normalizeKeywordArray([...nameTokens, ...storedKeywords]);

        for (const kw of candidateKeywords) {
            if (matchesKeyword(lower, kw)) {
                // Learned/custom keywords get a modest boost so custom user habits beat generic fallbacks
                const specificity =
                    kw.length + (kw.includes(' ') ? 12 : 0) + (isCustom ? 6 : 3);
                if (
                    !bestMatch ||
                    specificity > bestMatch.specificity ||
                    (specificity === bestMatch.specificity && isCustom)
                ) {
                    bestMatch = { resolvedName: catName, specificity, priority: -1 };
                }
            }
        }
    }

    // 2. Built-in static keyword fallback
    for (const catName of CATEGORY_PRIORITY_ORDER) {
        const keywords = CATEGORY_KEYWORDS[catName] || [];
        const priority = CATEGORY_PRIORITY_ORDER.indexOf(catName);

        for (const kw of keywords) {
            if (matchesKeyword(lower, kw)) {
                const resolved = resolveAvailableCategory(catName, availableCategories);
                if (!resolved) continue;
                const specificity = kw.length + (kw.includes(' ') ? 10 : 0);
                if (
                    !bestMatch ||
                    specificity > bestMatch.specificity ||
                    (specificity === bestMatch.specificity &&
                        bestMatch.priority !== -1 &&
                        priority < bestMatch.priority)
                ) {
                    bestMatch = { resolvedName: resolved, specificity, priority };
                }
            }
        }
    }

    return bestMatch ? bestMatch.resolvedName : null;
}
