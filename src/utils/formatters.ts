/**
 * Robust date and category formatters for SplitNest transactions.
 */

export interface PurchaseTimeInfo {
    time: string; // e.g. "12:39 AM"
    date: string; // e.g. "Today", "Yesterday", "28 Oct"
    full: string; // e.g. "Today, 12:39 AM" or "28 Oct, 2:30 PM"
    raw: string;
    isToday: boolean;
    isYesterday: boolean;
}

export interface CategoryMeta {
    icon: string;
    bgClass: string;
    textClass: string;
    colorKey?: string;
}

export interface CategoryColorTheme {
    key: string;
    label: string;
    bgClass: string;
    textClass: string;
    swatchClass: string;
}

export const CATEGORY_COLOR_THEMES: readonly CategoryColorTheme[] = [
    {
        key: 'emerald',
        label: 'Emerald',
        bgClass: 'bg-emerald-500/10',
        textClass: 'text-emerald-600 dark:text-emerald-400',
        swatchClass: 'bg-emerald-500',
    },
    {
        key: 'teal',
        label: 'Teal',
        bgClass: 'bg-teal-500/10',
        textClass: 'text-teal-600 dark:text-teal-400',
        swatchClass: 'bg-teal-500',
    },
    {
        key: 'amber',
        label: 'Amber',
        bgClass: 'bg-amber-500/10',
        textClass: 'text-amber-600 dark:text-amber-400',
        swatchClass: 'bg-amber-500',
    },
    {
        key: 'sky',
        label: 'Sky',
        bgClass: 'bg-sky-500/10',
        textClass: 'text-sky-600 dark:text-sky-400',
        swatchClass: 'bg-sky-500',
    },
    {
        key: 'purple',
        label: 'Violet',
        bgClass: 'bg-purple-500/10',
        textClass: 'text-purple-600 dark:text-purple-400',
        swatchClass: 'bg-purple-500',
    },
    {
        key: 'rose',
        label: 'Rose',
        bgClass: 'bg-rose-500/10',
        textClass: 'text-rose-600 dark:text-rose-400',
        swatchClass: 'bg-rose-500',
    },
    {
        key: 'orange',
        label: 'Orange',
        bgClass: 'bg-orange-500/10',
        textClass: 'text-orange-600 dark:text-orange-400',
        swatchClass: 'bg-orange-500',
    },
    {
        key: 'cyan',
        label: 'Cyan',
        bgClass: 'bg-cyan-500/10',
        textClass: 'text-cyan-600 dark:text-cyan-400',
        swatchClass: 'bg-cyan-500',
    },
    {
        key: 'indigo',
        label: 'Indigo',
        bgClass: 'bg-indigo-500/10',
        textClass: 'text-indigo-600 dark:text-indigo-400',
        swatchClass: 'bg-indigo-500',
    },
    {
        key: 'slate',
        label: 'Slate',
        bgClass: 'bg-slate-500/10',
        textClass: 'text-slate-600 dark:text-slate-400',
        swatchClass: 'bg-slate-500',
    },
];

const COLOR_THEME_MAP = new Map<string, CategoryColorTheme>(
    CATEGORY_COLOR_THEMES.map((t) => [t.key, t])
);
COLOR_THEME_MAP.set('blue', CATEGORY_COLOR_THEMES[3]); // map backend/legacy 'blue' -> sky

export interface CategoryIconPreset {
    icon: string;
    label: string;
    colorKey: string;
    bgClass: string;
    textClass: string;
}

const RAW_ICON_PRESETS: readonly { icon: string; label: string; colorKey: string }[] = [
    // Everyday Personal & Food
    { icon: 'local_cafe', label: 'Coffee & Cafe', colorKey: 'amber' },
    { icon: 'restaurant', label: 'Food & Dining', colorKey: 'amber' },
    { icon: 'bakery_dining', label: 'Bakery & Snacks', colorKey: 'orange' },
    { icon: 'local_bar', label: 'Drinks & Nightlife', colorKey: 'cyan' },
    { icon: 'shopping_bag', label: 'Shopping & Groceries', colorKey: 'rose' },
    { icon: 'redeem', label: 'Gifts & Treats', colorKey: 'rose' },
    // Bills, Home & Utilities
    { icon: 'home', label: 'Home & Rent', colorKey: 'purple' },
    { icon: 'bolt', label: 'Electricity & Power', colorKey: 'amber' },
    { icon: 'wifi', label: 'Internet & WiFi', colorKey: 'sky' },
    { icon: 'subscriptions', label: 'Subscriptions', colorKey: 'purple' },
    { icon: 'local_laundry_service', label: 'Laundry & Care', colorKey: 'cyan' },
    { icon: 'build', label: 'Repairs & Tools', colorKey: 'orange' },
    // Health, Study & Work
    { icon: 'fitness_center', label: 'Gym & Fitness', colorKey: 'emerald' },
    { icon: 'medical_services', label: 'Health & Medical', colorKey: 'rose' },
    { icon: 'school', label: 'Education & Books', colorKey: 'indigo' },
    { icon: 'work', label: 'Work & Office', colorKey: 'slate' },
    { icon: 'pets', label: 'Pets', colorKey: 'orange' },
    // Entertainment & Media
    { icon: 'movie', label: 'Movies & Cinema', colorKey: 'purple' },
    { icon: 'music_note', label: 'Music & Concerts', colorKey: 'rose' },
    { icon: 'auto_awesome', label: 'Entertainment', colorKey: 'purple' },
    // Transit & Trips
    { icon: 'directions_car', label: 'Car & Fuel', colorKey: 'orange' },
    { icon: 'two_wheeler', label: 'Two Wheeler', colorKey: 'orange' },
    { icon: 'directions_bus', label: 'Transit & Cab', colorKey: 'sky' },
    { icon: 'flight', label: 'Flights & Air', colorKey: 'sky' },
    { icon: 'hotel', label: 'Stay & Hotel', colorKey: 'purple' },
    { icon: 'hiking', label: 'Outdoors & Trek', colorKey: 'emerald' },
    { icon: 'snowboarding', label: 'Sports & Activities', colorKey: 'emerald' },
    { icon: 'beach_access', label: 'Vacation & Leisure', colorKey: 'teal' },
    // Finance, Tech & General
    { icon: 'payments', label: 'Bills & Cash', colorKey: 'amber' },
    { icon: 'savings', label: 'Savings', colorKey: 'emerald' },
    { icon: 'wallet', label: 'Wallet & Budget', colorKey: 'teal' },
    { icon: 'smartphone', label: 'Tech & Telecom', colorKey: 'indigo' },
    { icon: 'person', label: 'Personal', colorKey: 'indigo' },
    { icon: 'handshake', label: 'Transfers & Lent', colorKey: 'teal' },
    { icon: 'receipt_long', label: 'General', colorKey: 'emerald' },
    { icon: 'tag', label: 'Tag / Other', colorKey: 'slate' },
];

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconPreset[] = RAW_ICON_PRESETS.map((p) => {
    const theme = COLOR_THEME_MAP.get(p.colorKey) || CATEGORY_COLOR_THEMES[0];
    return {
        icon: p.icon,
        label: p.label,
        colorKey: theme.key,
        bgClass: theme.bgClass,
        textClass: theme.textClass,
    };
});

const ICON_PRESET_MAP = new Map<string, CategoryIconPreset>(
    CATEGORY_ICON_OPTIONS.map((p) => [p.icon, p])
);

export function getCategoryColorTheme(
    colorKey?: string | null,
    fallbackIcon?: string
): CategoryColorTheme {
    const normalized = colorKey ? colorKey.trim().toLowerCase() : '';
    if (normalized && COLOR_THEME_MAP.has(normalized)) {
        return COLOR_THEME_MAP.get(normalized)!;
    }
    if (fallbackIcon) {
        const preset = ICON_PRESET_MAP.get(fallbackIcon.trim());
        if (preset) {
            return COLOR_THEME_MAP.get(preset.colorKey) || CATEGORY_COLOR_THEMES[0];
        }
    }
    return CATEGORY_COLOR_THEMES[0];
}

const CUSTOM_CATEGORY_ICONS_STORAGE_KEY = 'splitnest_custom_category_icons';
const CUSTOM_CATEGORY_META_STORAGE_KEY = 'splitnest_custom_category_meta';

const customCategoryMetaMap = new Map<string, { icon?: string; color?: string }>();
try {
    if (typeof window !== 'undefined' && window.localStorage) {
        const legacyRaw = window.localStorage.getItem(CUSTOM_CATEGORY_ICONS_STORAGE_KEY);
        if (legacyRaw) {
            const parsed = JSON.parse(legacyRaw) as Record<string, string>;
            for (const [k, v] of Object.entries(parsed)) {
                if (k && typeof v === 'string' && v.trim()) {
                    customCategoryMetaMap.set(k.trim().toLowerCase(), { icon: v.trim() });
                }
            }
        }
        const metaRaw = window.localStorage.getItem(CUSTOM_CATEGORY_META_STORAGE_KEY);
        if (metaRaw) {
            const parsed = JSON.parse(metaRaw) as Record<
                string,
                { icon?: string | null; color?: string | null }
            >;
            for (const [k, v] of Object.entries(parsed)) {
                if (!k || !v || typeof v !== 'object') continue;
                const cleanIcon = v.icon ? String(v.icon).trim() : undefined;
                const cleanColor = v.color ? String(v.color).trim().toLowerCase() : undefined;
                if (cleanIcon || cleanColor) {
                    customCategoryMetaMap.set(k.trim().toLowerCase(), {
                        icon: cleanIcon,
                        color: cleanColor,
                    });
                }
            }
        }
    }
} catch {
    // ignore storage read errors
}

function persistCustomCategoryMeta(): void {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const serializedMeta: Record<string, { icon?: string; color?: string }> = {};
            const serializedIcons: Record<string, string> = {};
            for (const [k, v] of customCategoryMetaMap.entries()) {
                serializedMeta[k] = v;
                if (v.icon) serializedIcons[k] = v.icon;
            }
            window.localStorage.setItem(
                CUSTOM_CATEGORY_META_STORAGE_KEY,
                JSON.stringify(serializedMeta)
            );
            window.localStorage.setItem(
                CUSTOM_CATEGORY_ICONS_STORAGE_KEY,
                JSON.stringify(serializedIcons)
            );
        }
    } catch {
        // ignore storage write errors
    }
}

export function setCustomCategoryMeta(
    meta?: Record<string, { icon?: string | null; color?: string | null }> | null,
    merge = true
): void {
    if (!meta || typeof meta !== 'object') return;
    if (!merge) {
        customCategoryMetaMap.clear();
    }
    for (const [rawName, entry] of Object.entries(meta)) {
        const nameKey = rawName.trim().toLowerCase();
        if (!nameKey || !entry || typeof entry !== 'object') continue;
        const cleanIcon = entry.icon ? String(entry.icon).trim() : undefined;
        const cleanColor = entry.color ? String(entry.color).trim().toLowerCase() : undefined;
        const prev = customCategoryMetaMap.get(nameKey);
        if (cleanIcon || cleanColor) {
            customCategoryMetaMap.set(nameKey, {
                icon: cleanIcon || prev?.icon,
                color: cleanColor || prev?.color,
            });
        }
    }
    persistCustomCategoryMeta();
}

export function removeCustomCategoryMeta(categoryName?: string | null): void {
    const clean = String(categoryName || '').trim().toLowerCase();
    if (!clean) return;
    if (customCategoryMetaMap.delete(clean)) {
        persistCustomCategoryMeta();
    }
}

export function setCustomCategoryIcons(
    icons?: Record<string, string | null | undefined> | null,
    merge = true
): void {
    if (!icons || typeof icons !== 'object') return;
    if (!merge) {
        customCategoryMetaMap.clear();
    }
    for (const [rawName, rawIcon] of Object.entries(icons)) {
        const nameKey = rawName.trim().toLowerCase();
        const cleanIcon = rawIcon ? String(rawIcon).trim() : '';
        if (nameKey && cleanIcon) {
            const prev = customCategoryMetaMap.get(nameKey);
            customCategoryMetaMap.set(nameKey, {
                icon: cleanIcon,
                color: prev?.color,
            });
        }
    }
    persistCustomCategoryMeta();
}

/**
 * Parses timestamps in various formats (ISO-8601, YYYY-MM-DD HH:mm:ss, DD/MM/YYYY HH:mm:ss).
 */
export function parseCustomDate(dateStr?: string): Date | null {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const str = dateStr.trim();
    if (!str) return null;

    // 1. Try ISO 8601 directly if it includes 'T'
    if (str.includes('T')) {
        const d = new Date(str);
        if (!isNaN(d.getTime())) return d;
    }

    // 2. Try YYYY-MM-DD HH:mm:ss or YYYY/MM/DD
    const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (ymdMatch) {
        const year = parseInt(ymdMatch[1], 10);
        const month = parseInt(ymdMatch[2], 10) - 1;
        const day = parseInt(ymdMatch[3], 10);
        const hour = ymdMatch[4] ? parseInt(ymdMatch[4], 10) : 0;
        const minute = ymdMatch[5] ? parseInt(ymdMatch[5], 10) : 0;
        const second = ymdMatch[6] ? parseInt(ymdMatch[6], 10) : 0;
        const d = new Date(year, month, day, hour, minute, second);
        if (!isNaN(d.getTime())) return d;
    }

    // 3. Try DD/MM/YYYY HH:mm:ss or DD-MM-YYYY
    const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10) - 1;
        const year = parseInt(dmyMatch[3], 10);
        const hour = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0;
        const minute = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
        const second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
        const d = new Date(year, month, day, hour, minute, second);
        if (!isNaN(d.getTime())) return d;
    }

    // Fallback standard constructor
    const fallback = new Date(str.replace(' ', 'T'));
    if (!isNaN(fallback.getTime())) return fallback;

    return null;
}

/**
 * Formats a Date or timestamp string into a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`).
 */
export function toDateTimeLocalInput(value?: string | Date | null): string {
    const d =
        value instanceof Date
            ? value
            : typeof value === 'string' && value.trim()
              ? parseCustomDate(value)
              : new Date();
    const target = d && !isNaN(d.getTime()) ? d : new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

/**
 * Converts a `<input type="datetime-local">` string (`YYYY-MM-DDTHH:mm`) to an ISO-8601 string.
 */
export function fromDateTimeLocalInput(localVal?: string): string | undefined {
    if (!localVal || !localVal.trim()) return undefined;
    const d = new Date(localVal);
    return isNaN(d.getTime()) ? undefined : d.toISOString();
}

/**
 * Returns formatted time and date strings for transaction cards.
 */
export function formatPurchaseTime(dateStr?: string): PurchaseTimeInfo {
    if (!dateStr) {
        return {
            time: '',
            date: '',
            full: '',
            raw: '',
            isToday: false,
            isYesterday: false,
        };
    }

    const d = parseCustomDate(dateStr);
    if (!d) {
        return {
            time: '',
            date: dateStr,
            full: dateStr,
            raw: dateStr,
            isToday: false,
            isYesterday: false,
        };
    }

    const now = new Date();
    const isToday =
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear();

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const isYesterday =
        d.getDate() === yesterday.getDate() &&
        d.getMonth() === yesterday.getMonth() &&
        d.getFullYear() === yesterday.getFullYear();

    // Check if the original string contained time info (hour/min)
    const hasTimeComponent =
        dateStr.includes(':') || dateStr.includes('T') || (d.getHours() !== 0 || d.getMinutes() !== 0 || d.getSeconds() !== 0);

    const time = hasTimeComponent
        ? d.toLocaleTimeString(undefined, {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
          })
        : '';

    const date = isToday
        ? 'Today'
        : isYesterday
        ? 'Yesterday'
        : d.toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
          });

    const full = time ? `${date}, ${time}` : date;

    return {
        time,
        date,
        full,
        raw: dateStr,
        isToday,
        isYesterday,
    };
}

/**
 * Formats a date string into "Month YYYY", e.g. "October 2026", "November 2026".
 */
export function formatMonthYear(dateStr?: string): string {
    if (!dateStr) return 'Other';
    const d = parseCustomDate(dateStr);
    if (!d) return 'Other';
    return d.toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
    });
}

/**
 * Returns matching Material Symbol icon and tinted styling for categories.
 */
export function getCategoryMeta(category?: string): CategoryMeta {
    const c = (category || '').toLowerCase().trim();

    const customEntry = c ? customCategoryMetaMap.get(c) : undefined;
    if (customEntry?.icon) {
        const theme = getCategoryColorTheme(customEntry.color, customEntry.icon);
        return {
            icon: customEntry.icon,
            bgClass: theme.bgClass,
            textClass: theme.textClass,
            colorKey: theme.key,
        };
    }
    if (customEntry?.color) {
        const theme = getCategoryColorTheme(customEntry.color, 'receipt_long');
        return {
            icon: 'receipt_long',
            bgClass: theme.bgClass,
            textClass: theme.textClass,
            colorKey: theme.key,
        };
    }

    if (c.includes('coffee') || c.includes('cafe') || c.includes('chai') || c.includes('tea')) {
        return {
            icon: 'local_cafe',
            bgClass: 'bg-amber-500/10',
            textClass: 'text-amber-600 dark:text-amber-400',
        };
    }

    if (c.includes('bakery') || c.includes('pastry') || c.includes('dessert') || c.includes('cake')) {
        return {
            icon: 'bakery_dining',
            bgClass: 'bg-orange-500/10',
            textClass: 'text-orange-600 dark:text-orange-400',
        };
    }

    if (c.includes('gym') || c.includes('fitness') || c.includes('workout')) {
        return {
            icon: 'fitness_center',
            bgClass: 'bg-emerald-500/10',
            textClass: 'text-emerald-600 dark:text-emerald-400',
        };
    }

    if (
        c.includes('medical') ||
        c.includes('health') ||
        c.includes('pharmacy') ||
        c.includes('doctor') ||
        c.includes('clinic') ||
        c.includes('medicine')
    ) {
        return {
            icon: 'medical_services',
            bgClass: 'bg-rose-500/10',
            textClass: 'text-rose-600 dark:text-rose-400',
        };
    }

    if (c.includes('wifi') || c.includes('internet') || c.includes('broadband')) {
        return {
            icon: 'wifi',
            bgClass: 'bg-sky-500/10',
            textClass: 'text-sky-600 dark:text-sky-400',
        };
    }

    if (c.includes('electric') || c.includes('power') || c.includes('utility') || c.includes('utilities')) {
        return {
            icon: 'bolt',
            bgClass: 'bg-amber-500/10',
            textClass: 'text-amber-600 dark:text-amber-400',
        };
    }

    if (c.includes('subscri') || c.includes('netflix') || c.includes('spotify') || c.includes('streaming')) {
        return {
            icon: 'subscriptions',
            bgClass: 'bg-purple-500/10',
            textClass: 'text-purple-600 dark:text-purple-400',
        };
    }

    if (c.includes('pet') || c.includes('vet') || c.includes('dog') || c.includes('cat')) {
        return {
            icon: 'pets',
            bgClass: 'bg-orange-500/10',
            textClass: 'text-orange-600 dark:text-orange-400',
        };
    }

    if (c.includes('school') || c.includes('educat') || c.includes('tuition') || c.includes('course') || c.includes('book')) {
        return {
            icon: 'school',
            bgClass: 'bg-indigo-500/10',
            textClass: 'text-indigo-600 dark:text-indigo-400',
        };
    }

    if (c.includes('music') || c.includes('concert')) {
        return {
            icon: 'music_note',
            bgClass: 'bg-rose-500/10',
            textClass: 'text-rose-600 dark:text-rose-400',
        };
    }

    if (c.includes('rent') || c.includes('home') || c.includes('house') || c.includes('apartment')) {
        return {
            icon: 'home',
            bgClass: 'bg-purple-500/10',
            textClass: 'text-purple-600 dark:text-purple-400',
        };
    }

    if (c.includes('repair') || c.includes('maint') || c.includes('plumb') || c.includes('tool')) {
        return {
            icon: 'build',
            bgClass: 'bg-orange-500/10',
            textClass: 'text-orange-600 dark:text-orange-400',
        };
    }

    if (c.includes('laundry') || c.includes('dry clean')) {
        return {
            icon: 'local_laundry_service',
            bgClass: 'bg-cyan-500/10',
            textClass: 'text-cyan-600 dark:text-cyan-400',
        };
    }

    if (c.includes('gift') || c.includes('present')) {
        return {
            icon: 'redeem',
            bgClass: 'bg-rose-500/10',
            textClass: 'text-rose-600 dark:text-rose-400',
        };
    }

    if (c.includes('work') || c.includes('office')) {
        return {
            icon: 'work',
            bgClass: 'bg-slate-500/10',
            textClass: 'text-slate-600 dark:text-slate-400',
        };
    }

    if (
        c.includes('beverage') ||
        c.includes('drink') ||
        c.includes('water') ||
        c.includes('bar') ||
        c.includes('beer') ||
        c.includes('juice') ||
        (c.includes('snack') && !c.includes('bulk'))
    ) {
        return {
            icon: 'local_bar',
            bgClass: 'bg-cyan-500/10',
            textClass: 'text-cyan-600 dark:text-cyan-400',
        };
    }

    if (
        c.includes('grocer') ||
        c.includes('suppl') ||
        c.includes('toiletr') ||
        c.includes('disposable') ||
        c.includes('mart')
    ) {
        return {
            icon: 'shopping_bag',
            bgClass: 'bg-teal-500/10',
            textClass: 'text-teal-600 dark:text-teal-400',
        };
    }

    if (
        c.includes('food') ||
        c.includes('dine') ||
        c.includes('dining') ||
        c.includes('lunch') ||
        c.includes('dinner') ||
        c.includes('breakfast') ||
        c.includes('cafe') ||
        c.includes('dhaba')
    ) {
        return {
            icon: 'restaurant',
            bgClass: 'bg-amber-500/10',
            textClass: 'text-amber-600 dark:text-amber-400',
        };
    }

    if (
        c.includes('fuel') ||
        c.includes('petrol') ||
        c.includes('diesel') ||
        c.includes('charging')
    ) {
        return {
            icon: 'directions_car',
            bgClass: 'bg-orange-500/10',
            textClass: 'text-orange-600 dark:text-orange-400',
        };
    }

    if (
        c.includes('transport') ||
        c.includes('travel') ||
        c.includes('cab') ||
        c.includes('taxi') ||
        c.includes('auto') ||
        c.includes('bus') ||
        c.includes('rental') ||
        c.includes('parking') ||
        c.includes('toll') ||
        c.includes('flight') ||
        c.includes('train')
    ) {
        return {
            icon: 'directions_bus',
            bgClass: 'bg-blue-500/10',
            textClass: 'text-blue-600 dark:text-blue-400',
        };
    }

    if (
        c.includes('accommodat') ||
        c.includes('stay') ||
        c.includes('hotel') ||
        c.includes('resort') ||
        c.includes('room') ||
        c.includes('camp') ||
        c.includes('hostel') ||
        c.includes('homestay')
    ) {
        return {
            icon: 'hotel',
            bgClass: 'bg-purple-500/10',
            textClass: 'text-purple-600 dark:text-purple-400',
        };
    }

    if (
        c.includes('entertain') ||
        c.includes('movie') ||
        c.includes('club') ||
        c.includes('game') ||
        c.includes('recreation')
    ) {
        return {
            icon: 'auto_awesome',
            bgClass: 'bg-violet-500/10',
            textClass: 'text-violet-600 dark:text-violet-400',
        };
    }

    if (
        c.includes('activity') ||
        c.includes('activities') ||
        c.includes('ski') ||
        c.includes('trek') ||
        c.includes('sport') ||
        c.includes('adventure') ||
        c.includes('paragliding') ||
        c.includes('rafting') ||
        c.includes('ropeway') ||
        c.includes('sightseeing')
    ) {
        return {
            icon: 'snowboarding',
            bgClass: 'bg-emerald-500/10',
            textClass: 'text-emerald-600 dark:text-emerald-400',
        };
    }

    if (
        c.includes('shopping') ||
        c.includes('mall') ||
        c.includes('market') ||
        c.includes('souvenir') ||
        c.includes('handicraft') ||
        c.includes('cloth') ||
        c.includes('gift')
    ) {
        return {
            icon: 'shopping_bag',
            bgClass: 'bg-rose-500/10',
            textClass: 'text-rose-600 dark:text-rose-400',
        };
    }

    if (
        c.includes('personal') ||
        c.includes('laundry') ||
        c.includes('individual')
    ) {
        return {
            icon: 'person',
            bgClass: 'bg-indigo-500/10',
            textClass: 'text-indigo-600 dark:text-indigo-400',
        };
    }

    return {
        icon: 'receipt_long',
        bgClass: 'bg-primary/10',
        textClass: 'text-primary',
    };
}

import { formatAmountInCurrency } from './currencyUtils';

export function formatCurrency(amount: number, currency = 'INR'): string {
    return formatAmountInCurrency(amount, currency);
}
