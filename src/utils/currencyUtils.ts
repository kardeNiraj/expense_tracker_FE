import { apiFetch } from '../api/client';

export interface CurrencyMeta {
    code: string;
    symbol: string;
    name: string;
    decimals: number;
    flag: string;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyMeta[] = [
    { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2, flag: '🇮🇳' },
    { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, flag: '🇺🇸' },
    { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, flag: '🇪🇺' },
    { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2, flag: '🇬🇧' },
    { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', decimals: 2, flag: '🇦🇪' },
    { code: 'THB', symbol: '฿', name: 'Thai Baht', decimals: 2, flag: '🇹🇭' },
    { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2, flag: '🇸🇬' },
    { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2, flag: '🇲🇾' },
    { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', decimals: 0, flag: '🇻🇳' },
    { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', decimals: 0, flag: '🇮🇩' },
    { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0, flag: '🇯🇵' },
    { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0, flag: '🇰🇷' },
    { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2, flag: '🇦🇺' },
    { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2, flag: '🇨🇦' },
    { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', decimals: 2, flag: '🇨🇭' },
    { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', decimals: 2, flag: '🇨🇳' },
    { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', decimals: 2, flag: '🇭🇰' },
    { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', decimals: 2, flag: '🇳🇿' },
    { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', decimals: 2, flag: '🇸🇦' },
    { code: 'QAR', symbol: 'QR', name: 'Qatari Riyal', decimals: 2, flag: '🇶🇦' },
    { code: 'OMR', symbol: 'OMR', name: 'Omani Rial', decimals: 3, flag: '🇴🇲' },
    { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee', decimals: 2, flag: '🇱🇰' },
    { code: 'NPR', symbol: 'रु', name: 'Nepalese Rupee', decimals: 2, flag: '🇳🇵' },
    { code: 'MVR', symbol: 'Rf', name: 'Maldivian Rufiyaa', decimals: 2, flag: '🇲🇻' },
    { code: 'TRY', symbol: '₺', name: 'Turkish Lira', decimals: 2, flag: '🇹🇷' },
    { code: 'PHP', symbol: '₱', name: 'Philippine Peso', decimals: 2, flag: '🇵🇭' },
    { code: 'TWD', symbol: 'NT$', name: 'Taiwan Dollar', decimals: 2, flag: '🇹🇼' },
    { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', decimals: 2, flag: '🇪🇬' },
    { code: 'ZAR', symbol: 'R', name: 'South African Rand', decimals: 2, flag: '🇿🇦' },
    { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', decimals: 2, flag: '🇧🇷' },
    { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso', decimals: 2, flag: '🇲🇽' },
    { code: 'GEL', symbol: '₾', name: 'Georgian Lari', decimals: 2, flag: '🇬🇪' },
    { code: 'KZT', symbol: '₸', name: 'Kazakhstani Tenge', decimals: 2, flag: '🇰🇿' },
    { code: 'MUR', symbol: '₨', name: 'Mauritian Rupee', decimals: 2, flag: '🇲🇺' },
];

export interface DetectedCountryLocation {
    countryCode: string;
    countryName: string;
    currency: string;
    symbol: string;
    currencyName: string;
    decimals: number;
    detectionMethod: 'GPS' | 'EDGE_HEADER' | 'IP_GEO' | 'TIMEZONE' | 'CACHED' | 'MANUAL';
    detectedAt?: number;
}

const TIMEZONE_TO_COUNTRY: Record<string, { code: string; name: string; currency: string }> = {
    'Asia/Kolkata': { code: 'IN', name: 'India', currency: 'INR' },
    'Asia/Calcutta': { code: 'IN', name: 'India', currency: 'INR' },
    'Asia/Bangkok': { code: 'TH', name: 'Thailand', currency: 'THB' },
    'Asia/Dubai': { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
    'Asia/Singapore': { code: 'SG', name: 'Singapore', currency: 'SGD' },
    'Asia/Kuala_Lumpur': { code: 'MY', name: 'Malaysia', currency: 'MYR' },
    'Asia/Ho_Chi_Minh': { code: 'VN', name: 'Vietnam', currency: 'VND' },
    'Asia/Saigon': { code: 'VN', name: 'Vietnam', currency: 'VND' },
    'Asia/Jakarta': { code: 'ID', name: 'Indonesia', currency: 'IDR' },
    'Asia/Makassar': { code: 'ID', name: 'Indonesia', currency: 'IDR' },
    'Asia/Tokyo': { code: 'JP', name: 'Japan', currency: 'JPY' },
    'Asia/Seoul': { code: 'KR', name: 'South Korea', currency: 'KRW' },
    'Asia/Hong_Kong': { code: 'HK', name: 'Hong Kong', currency: 'HKD' },
    'Asia/Shanghai': { code: 'CN', name: 'China', currency: 'CNY' },
    'Asia/Taipei': { code: 'TW', name: 'Taiwan', currency: 'TWD' },
    'Asia/Manila': { code: 'PH', name: 'Philippines', currency: 'PHP' },
    'Asia/Colombo': { code: 'LK', name: 'Sri Lanka', currency: 'LKR' },
    'Asia/Kathmandu': { code: 'NP', name: 'Nepal', currency: 'NPR' },
    'Asia/Katmandu': { code: 'NP', name: 'Nepal', currency: 'NPR' },
    'Indian/Maldives': { code: 'MV', name: 'Maldives', currency: 'MVR' },
    'Indian/Mauritius': { code: 'MU', name: 'Mauritius', currency: 'MUR' },
    'Asia/Riyadh': { code: 'SA', name: 'Saudi Arabia', currency: 'SAR' },
    'Asia/Qatar': { code: 'QA', name: 'Qatar', currency: 'QAR' },
    'Asia/Muscat': { code: 'OM', name: 'Oman', currency: 'OMR' },
    'Asia/Tbilisi': { code: 'GE', name: 'Georgia', currency: 'GEL' },
    'Asia/Almaty': { code: 'KZ', name: 'Kazakhstan', currency: 'KZT' },
    'Europe/London': { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
    'Europe/Paris': { code: 'FR', name: 'France', currency: 'EUR' },
    'Europe/Berlin': { code: 'DE', name: 'Germany', currency: 'EUR' },
    'Europe/Rome': { code: 'IT', name: 'Italy', currency: 'EUR' },
    'Europe/Madrid': { code: 'ES', name: 'Spain', currency: 'EUR' },
    'Europe/Amsterdam': { code: 'NL', name: 'Netherlands', currency: 'EUR' },
    'Europe/Zurich': { code: 'CH', name: 'Switzerland', currency: 'CHF' },
    'Europe/Istanbul': { code: 'TR', name: 'Turkey', currency: 'TRY' },
    'America/New_York': { code: 'US', name: 'United States', currency: 'USD' },
    'America/Chicago': { code: 'US', name: 'United States', currency: 'USD' },
    'America/Denver': { code: 'US', name: 'United States', currency: 'USD' },
    'America/Los_Angeles': { code: 'US', name: 'United States', currency: 'USD' },
    'America/Toronto': { code: 'CA', name: 'Canada', currency: 'CAD' },
    'America/Vancouver': { code: 'CA', name: 'Canada', currency: 'CAD' },
    'Australia/Sydney': { code: 'AU', name: 'Australia', currency: 'AUD' },
    'Australia/Melbourne': { code: 'AU', name: 'Australia', currency: 'AUD' },
    'Pacific/Auckland': { code: 'NZ', name: 'New Zealand', currency: 'NZD' },
};

const CURRENCY_MAP = new Map<string, CurrencyMeta>(
    SUPPORTED_CURRENCIES.map((c) => [c.code, c])
);

const LOCATION_CONSENT_KEY = 'splitnest_location_consent_v1';
const FX_RATES_CACHE_KEY = 'splitnest_fx_rates_cache_v1';
const DETECTED_COUNTRY_CACHE_KEY = 'splitnest_detected_country_v1';
const GPS_COUNTRY_CACHE_KEY = 'splitnest_gps_country_v1';
const DETECTED_COUNTRY_TTL_MS = 30 * 60 * 1000; // 30 minutes

const COUNTRY_TO_CURRENCY_INFO: Record<string, { name: string; currency: string }> = {
    IN: { name: 'India', currency: 'INR' },
    US: { name: 'United States', currency: 'USD' },
    GB: { name: 'United Kingdom', currency: 'GBP' },
    UK: { name: 'United Kingdom', currency: 'GBP' },
    AE: { name: 'United Arab Emirates', currency: 'AED' },
    TH: { name: 'Thailand', currency: 'THB' },
    SG: { name: 'Singapore', currency: 'SGD' },
    MY: { name: 'Malaysia', currency: 'MYR' },
    VN: { name: 'Vietnam', currency: 'VND' },
    ID: { name: 'Indonesia', currency: 'IDR' },
    JP: { name: 'Japan', currency: 'JPY' },
    KR: { name: 'South Korea', currency: 'KRW' },
    AU: { name: 'Australia', currency: 'AUD' },
    CA: { name: 'Canada', currency: 'CAD' },
    CH: { name: 'Switzerland', currency: 'CHF' },
    CN: { name: 'China', currency: 'CNY' },
    HK: { name: 'Hong Kong', currency: 'HKD' },
    NZ: { name: 'New Zealand', currency: 'NZD' },
    SA: { name: 'Saudi Arabia', currency: 'SAR' },
    QA: { name: 'Qatar', currency: 'QAR' },
    OM: { name: 'Oman', currency: 'OMR' },
    LK: { name: 'Sri Lanka', currency: 'LKR' },
    NP: { name: 'Nepal', currency: 'NPR' },
    MV: { name: 'Maldives', currency: 'MVR' },
    TR: { name: 'Turkey', currency: 'TRY' },
    PH: { name: 'Philippines', currency: 'PHP' },
    TW: { name: 'Taiwan', currency: 'TWD' },
    EG: { name: 'Egyptian', currency: 'EGP' },
    ZA: { name: 'South Africa', currency: 'ZAR' },
    BR: { name: 'Brazil', currency: 'BRL' },
    MX: { name: 'Mexico', currency: 'MXN' },
    GE: { name: 'Georgia', currency: 'GEL' },
    KZ: { name: 'Kazakhstan', currency: 'KZT' },
    MU: { name: 'Mauritius', currency: 'MUR' },
    FR: { name: 'France', currency: 'EUR' },
    DE: { name: 'Germany', currency: 'EUR' },
    IT: { name: 'Italy', currency: 'EUR' },
    ES: { name: 'Spain', currency: 'EUR' },
    NL: { name: 'Netherlands', currency: 'EUR' },
    BE: { name: 'Belgium', currency: 'EUR' },
    AT: { name: 'Austria', currency: 'EUR' },
    PT: { name: 'Portugal', currency: 'EUR' },
    IE: { name: 'Ireland', currency: 'EUR' },
    FI: { name: 'Finland', currency: 'EUR' },
    GR: { name: 'Greece', currency: 'EUR' },
};

export function normalizeCurrency(code?: string | null, fallback = 'INR'): string {
    const clean = String(code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '');
    return clean.length === 3 ? clean : fallback;
}

export function getCurrencyMeta(code?: string | null): CurrencyMeta {
    const norm = normalizeCurrency(code, 'INR');
    return (
        CURRENCY_MAP.get(norm) || {
            code: norm,
            symbol: norm,
            name: norm,
            decimals: 2,
            flag: '🌍',
        }
    );
}

export function formatAmountInCurrency(amount: number, currencyCode = 'INR'): string {
    const safe = Number(amount) || 0;
    const norm = normalizeCurrency(currencyCode, 'INR');
    const meta = getCurrencyMeta(norm);
    if (norm === 'INR') {
        return `₹${safe.toLocaleString('en-IN')}`;
    }
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: norm,
            minimumFractionDigits: safe % 1 === 0 ? 0 : meta.decimals,
            maximumFractionDigits: meta.decimals,
        }).format(safe);
    } catch {
        return `${meta.symbol}${safe.toLocaleString('en-US')}`;
    }
}

export function getLocationConsent(): 'granted' | 'denied' | 'unset' {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return 'unset';
        const val = window.localStorage.getItem(LOCATION_CONSENT_KEY);
        if (val === 'granted' || val === 'denied') return val;
        return 'unset';
    } catch {
        return 'unset';
    }
}

export function setLocationConsent(value: 'granted' | 'denied'): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(LOCATION_CONSENT_KEY, value);
    } catch {
        // ignore storage errors
    }
}

export interface CachedFxRates {
    baseCurrency: string;
    rates: Record<string, number>;
    fetchedAt: string | null;
    cachedAt: number;
    source?: string;
}

export function saveFxRatesCache(payload: CachedFxRates): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(FX_RATES_CACHE_KEY, JSON.stringify(payload));
    } catch {
        // ignore
    }
}

export function loadFxRatesCache(expectedBase?: string): CachedFxRates | null {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(FX_RATES_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CachedFxRates;
        if (!parsed || !parsed.rates) return null;
        if (expectedBase && normalizeCurrency(parsed.baseCurrency) !== normalizeCurrency(expectedBase)) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function saveDetectedCountryCache(loc: DetectedCountryLocation): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(
            DETECTED_COUNTRY_CACHE_KEY,
            JSON.stringify({ ...loc, detectedAt: Date.now() })
        );
    } catch {
        // ignore
    }
}

export function loadDetectedCountryCache(): DetectedCountryLocation | null {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(DETECTED_COUNTRY_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as DetectedCountryLocation;
        if (!parsed?.currency || !parsed.detectedAt) return null;
        if (Date.now() - parsed.detectedAt > DETECTED_COUNTRY_TTL_MS) return null;
        return parsed;
    } catch {
        return null;
    }
}

export function saveGpsCountryCache(loc: DetectedCountryLocation): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(
            GPS_COUNTRY_CACHE_KEY,
            JSON.stringify({ ...loc, detectionMethod: 'GPS', detectedAt: Date.now() })
        );
    } catch {
        // ignore
    }
}

export function loadGpsCountryCache(): DetectedCountryLocation | null {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(GPS_COUNTRY_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as DetectedCountryLocation;
        if (!parsed?.currency || !parsed.detectedAt || parsed.detectionMethod !== 'GPS') {
            return null;
        }
        if (Date.now() - parsed.detectedAt > DETECTED_COUNTRY_TTL_MS) return null;
        return parsed;
    } catch {
        return null;
    }
}

export function clearGpsCountryCache(): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.removeItem(GPS_COUNTRY_CACHE_KEY);
    } catch {
        // ignore
    }
}

export function resolveCountryCodeClient(
    rawCountryCode?: string | null,
    detectionMethod: DetectedCountryLocation['detectionMethod'] = 'IP_GEO',
    fallbackName?: string
): DetectedCountryLocation | null {
    const code = String(rawCountryCode || '')
        .trim()
        .toUpperCase()
        .slice(0, 2);
    if (!code || !/^[A-Z]{2}$/.test(code)) return null;
    const hit = COUNTRY_TO_CURRENCY_INFO[code];
    const meta = getCurrencyMeta(hit?.currency || 'INR');
    return {
        countryCode: code,
        countryName: hit?.name || fallbackName || code,
        currency: meta.code,
        symbol: meta.symbol,
        currencyName: meta.name,
        decimals: meta.decimals,
        detectionMethod,
        detectedAt: Date.now(),
    };
}

/**
 * Browser-side IP country fallback for VPN / local BE testing when server sees loopback IP
 * or proxy strips client IP headers.
 */
export async function detectIpCountryClient(): Promise<DetectedCountryLocation | null> {
    if (typeof fetch === 'undefined') return null;
    try {
        const resp = await fetch('https://api.country.is/', {
            signal: AbortSignal.timeout(3000),
            cache: 'no-store',
        });
        if (resp.ok) {
            const json = (await resp.json()) as { country?: string };
            const resolved = resolveCountryCodeClient(json?.country, 'IP_GEO');
            if (resolved) return resolved;
        }
    } catch {
        // fall through to secondary endpoint
    }
    try {
        const resp = await fetch('https://get.geojs.io/v1/ip/country.json', {
            signal: AbortSignal.timeout(3000),
            cache: 'no-store',
        });
        if (resp.ok) {
            const json = (await resp.json()) as { country?: string; name?: string };
            const resolved = resolveCountryCodeClient(json?.country, 'IP_GEO', json?.name);
            if (resolved) return resolved;
        }
    } catch {
        // ignore
    }
    return null;
}

/**
 * Computes 1 `fromCurrency` in `toCurrency` using a `rates` map keyed by `ratesBase`
 * (typically user's `nativeCurrency`, where `rates[foreign] = foreign per 1 native`).
 */
export function computeRateBetween(
    fromCurrency: string,
    toCurrency: string,
    rates?: Record<string, number> | null,
    ratesBase = 'INR'
): number | null {
    const from = normalizeCurrency(fromCurrency);
    const to = normalizeCurrency(toCurrency);
    if (from === to) return 1;
    if (!rates) return null;

    const base = normalizeCurrency(ratesBase);
    const roundRate = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

    if (to === base) {
        const unitsPerNative = Number(rates[from]);
        if (Number.isFinite(unitsPerNative) && unitsPerNative > 0) {
            return roundRate(1 / unitsPerNative);
        }
    }

    if (from === base) {
        const unitsPerFrom = Number(rates[to]);
        if (Number.isFinite(unitsPerFrom) && unitsPerFrom > 0) {
            return roundRate(unitsPerFrom);
        }
    }

    const fromPerBase = Number(rates[from]);
    const toPerBase = Number(rates[to]);
    if (
        Number.isFinite(fromPerBase) &&
        fromPerBase > 0 &&
        Number.isFinite(toPerBase) &&
        toPerBase > 0
    ) {
        return roundRate(toPerBase / fromPerBase);
    }

    return null;
}

export function detectTimezoneCountryOffline(): DetectedCountryLocation | null {
    try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!tz) return null;
        const hit = TIMEZONE_TO_COUNTRY[tz];
        if (!hit) return null;
        const meta = getCurrencyMeta(hit.currency);
        return {
            countryCode: hit.code,
            countryName: hit.name,
            currency: meta.code,
            symbol: meta.symbol,
            currencyName: meta.name,
            decimals: meta.decimals,
            detectionMethod: 'TIMEZONE',
            detectedAt: Date.now(),
        };
    } catch {
        return null;
    }
}

export async function detectGpsCountry(): Promise<DetectedCountryLocation | null> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return null;
    }
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 1000 * 60 * 15,
        });
    });

    const { latitude, longitude } = position.coords;
    const res = await apiFetch<DetectedCountryLocation | null>(
        `/fx/reverse-geocode?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`
    );
    if (res?.currency) {
        const enriched: DetectedCountryLocation = {
            ...res,
            detectionMethod: 'GPS',
            detectedAt: Date.now(),
        };
        saveGpsCountryCache(enriched);
        saveDetectedCountryCache(enriched);
        return enriched;
    }
    return null;
}
