import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { FxContextResponse, FxRatesResponse } from './types';
import {
    detectIpCountryClient,
    detectTimezoneCountryOffline,
    loadDetectedCountryCache,
    loadFxRatesCache,
    normalizeCurrency,
    saveDetectedCountryCache,
    saveFxRatesCache,
} from '../utils/currencyUtils';

export const fxQueryKeys = {
    context: (nativeCurrency: string) => ['fx', 'context', nativeCurrency] as const,
    rates: (baseCurrency: string) => ['fx', 'rates', baseCurrency] as const,
};

export async function fetchFxContextApi(nativeCurrency = 'INR'): Promise<FxContextResponse> {
    const cleanBase = normalizeCurrency(nativeCurrency, 'INR');
    const tz =
        typeof Intl !== 'undefined'
            ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
            : '';
    const params = new URLSearchParams({
        nativeCurrency: cleanBase,
        ...(tz ? { timezone: tz } : {}),
    });

    const data = await apiFetch<FxContextResponse>(`/fx/context?${params.toString()}`);

    let resolvedDetected = data?.detected || null;
    if (!resolvedDetected || resolvedDetected.detectionMethod === 'TIMEZONE') {
        const clientIpDetected = await detectIpCountryClient();
        if (clientIpDetected) {
            resolvedDetected = clientIpDetected;
        }
    }

    const enriched: FxContextResponse = {
        ...data,
        detected: resolvedDetected,
    };

    if (enriched?.rates) {
        saveFxRatesCache({
            baseCurrency: enriched.nativeCurrency || cleanBase,
            rates: enriched.rates,
            fetchedAt: enriched.fetchedAt,
            cachedAt: Date.now(),
            source: enriched.source,
        });
    }
    if (enriched?.detected?.currency) {
        saveDetectedCountryCache(enriched.detected);
    }
    return enriched;
}

export async function fetchFxRatesApi(
    baseCurrency = 'INR',
    forceRefresh = false
): Promise<FxRatesResponse> {
    const cleanBase = normalizeCurrency(baseCurrency, 'INR');
    const data = await apiFetch<FxRatesResponse>(
        `/fx/rates?base=${encodeURIComponent(cleanBase)}${forceRefresh ? '&refresh=true' : ''}`
    );
    if (data?.rates) {
        saveFxRatesCache({
            baseCurrency: data.baseCurrency || cleanBase,
            rates: data.rates,
            fetchedAt: data.fetchedAt,
            cachedAt: Date.now(),
            source: data.source,
        });
    }
    return data;
}

export function useFxContext(nativeCurrency = 'INR', enabled = true) {
    const cleanNative = normalizeCurrency(nativeCurrency, 'INR');

    return useQuery<FxContextResponse>({
        queryKey: fxQueryKeys.context(cleanNative),
        queryFn: async () => {
            try {
                return await fetchFxContextApi(cleanNative);
            } catch {
                const cachedRates = loadFxRatesCache(cleanNative);
                const cachedLoc = loadDetectedCountryCache() || detectTimezoneCountryOffline();
                return {
                    nativeCurrency: cleanNative,
                    detected: cachedLoc,
                    rates: cachedRates?.rates || { [cleanNative]: 1 },
                    fetchedAt: cachedRates?.fetchedAt || null,
                    stale: true,
                    source: 'offline_cache',
                };
            }
        },
        enabled,
        staleTime: 1000 * 10,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: 1,
    });
}
