import React, { useMemo, useState } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { AnimatedSheet } from '../Motion/MotionPrimitives';
import { triggerHaptic } from '../../utils/haptics';
import {
    SUPPORTED_CURRENCIES,
    formatAmountInCurrency,
    getCurrencyMeta,
    normalizeCurrency,
    type DetectedCountryLocation,
} from '../../utils/currencyUtils';

interface CurrencyPickerSheetProps {
    isOpen: boolean;
    selectedCurrency: string;
    nativeCurrency: string;
    title?: string;
    onSelect: (code: string) => void;
    onClose: () => void;
}

export const CurrencyPickerSheet: React.FC<CurrencyPickerSheetProps> = ({
    isOpen,
    selectedCurrency,
    nativeCurrency,
    title = 'Select Currency',
    onSelect,
    onClose,
}) => {
    const [search, setSearch] = useState('');
    const normSelected = normalizeCurrency(selectedCurrency, 'INR');
    const normNative = normalizeCurrency(nativeCurrency, 'INR');

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return SUPPORTED_CURRENCIES;
        return SUPPORTED_CURRENCIES.filter(
            (c) =>
                c.code.toLowerCase().includes(q) ||
                c.name.toLowerCase().includes(q) ||
                c.symbol.toLowerCase().includes(q)
        );
    }, [search]);

    return (
        <AnimatedSheet
            isOpen={isOpen}
            onClose={onClose}
            zIndexClass="z-80"
            sheetClassName="w-full max-w-md bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 shadow-2xl overflow-hidden max-h-[82dvh] flex flex-col"
        >
            <div className="px-4 py-3.5 border-b border-outline-variant/20 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                    <h3 className="text-sm font-bold text-on-surface font-headline truncate">
                        {title}
                    </h3>
                    <p className="text-[11px] text-on-surface-variant">
                        Your native currency is {normNative}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
                    aria-label="Close currency picker"
                >
                    <AppIcon name="close" className="text-[18px]" />
                </button>
            </div>

            <div className="p-3 border-b border-outline-variant/15 shrink-0">
                <div className="relative">
                    <AppIcon
                        name="search"
                        className="text-[17px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search currency (USD, THB, Euro, Yen...)"
                        className="w-full h-9 pl-9 pr-3 rounded-xl bg-surface-container border border-outline-variant/30 text-xs text-on-surface focus:border-primary focus:outline-none"
                    />
                </div>
            </div>

            <div className="p-2 overflow-y-auto overscroll-contain space-y-1">
                {filtered.map((c) => {
                    const isSelected = c.code === normSelected;
                    const isNative = c.code === normNative;
                    return (
                        <button
                            key={c.code}
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                onSelect(c.code);
                                onClose();
                            }}
                            className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                isSelected
                                    ? 'bg-primary/12 border border-primary/35 text-on-surface'
                                    : 'hover:bg-surface-container text-on-surface'
                            }`}
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-lg leading-none shrink-0">{c.flag}</span>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold font-mono">{c.code}</span>
                                        <span className="text-xs text-on-surface-variant font-mono">
                                            ({c.symbol})
                                        </span>
                                        {isNative && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary/15 text-secondary font-semibold">
                                                Native
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-on-surface-variant truncate">
                                        {c.name}
                                    </p>
                                </div>
                            </div>
                            {isSelected && (
                                <AppIcon name="check_circle" className="text-[18px] text-primary shrink-0" />
                            )}
                        </button>
                    );
                })}
            </div>
        </AnimatedSheet>
    );
};

interface TravelCurrencyBarProps {
    selectedCurrency: string;
    nativeCurrency: string;
    exchangeRate: number;
    amountLogged: number;
    detectedLocation: DetectedCountryLocation | null;
    isDetectingGps: boolean;
    isRefreshingIp?: boolean;
    needsLocationConsent: boolean;
    onAllowGpsConsent: () => void;
    onDetectGps: () => void;
    onRefreshIp?: () => void;
    onChangeCurrency: (code: string) => void;
    onChangeExchangeRate: (rate: number) => void;
    disabled?: boolean;
}

export const TravelCurrencyBar: React.FC<TravelCurrencyBarProps> = ({
    selectedCurrency,
    nativeCurrency,
    exchangeRate,
    amountLogged,
    detectedLocation,
    isDetectingGps,
    isRefreshingIp = false,
    needsLocationConsent,
    onAllowGpsConsent,
    onDetectGps,
    onRefreshIp,
    onChangeCurrency,
    onChangeExchangeRate,
    disabled = false,
}) => {
    const [showPicker, setShowPicker] = useState(false);
    const [isEditingRate, setIsEditingRate] = useState(false);
    const [rateDraft, setRateDraft] = useState('');

    const normSelected = normalizeCurrency(selectedCurrency, 'INR');
    const normNative = normalizeCurrency(nativeCurrency, 'INR');
    const selectedMeta = getCurrencyMeta(normSelected);
    const isForeign = normSelected !== normNative;
    const convertedNative = isForeign
        ? Math.round(amountLogged * (exchangeRate || 1) * 100) / 100
        : amountLogged;

    const handleSaveRate = (e: React.FormEvent) => {
        e.preventDefault();
        const parsed = Number(rateDraft);
        if (Number.isFinite(parsed) && parsed > 0) {
            onChangeExchangeRate(Math.round(parsed * 1_000_000) / 1_000_000);
            triggerHaptic('success');
        }
        setIsEditingRate(false);
    };

    return (
        <>
            <div className="bg-surface-card rounded-2xl p-3 border border-border-subtle shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => setShowPicker(true)}
                            className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            title="Change expense currency"
                        >
                            <span>{selectedMeta.flag}</span>
                            <span className="font-mono">{selectedMeta.code}</span>
                            <AppIcon name="expand_more" className="text-[15px] text-on-surface-variant" />
                        </button>

                        {detectedLocation && (
                            <span className="text-[11px] text-on-surface-variant truncate flex items-center gap-1">
                                <AppIcon name="public" className="text-[13px] text-primary shrink-0" />
                                <span className="truncate">
                                    {detectedLocation.countryName}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-surface-container font-mono uppercase">
                                    {detectedLocation.detectionMethod === 'GPS'
                                        ? 'GPS'
                                        : detectedLocation.detectionMethod === 'TIMEZONE'
                                          ? 'TZ'
                                          : 'IP'}
                                </span>
                                {onRefreshIp && !disabled && (
                                    <button
                                        type="button"
                                        disabled={isRefreshingIp}
                                        onClick={onRefreshIp}
                                        className="w-5 h-5 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-primary cursor-pointer shrink-0 disabled:opacity-50"
                                        title="Re-detect country via IP / VPN"
                                        aria-label="Re-detect country via IP or VPN"
                                    >
                                        <AppIcon
                                            name="refresh"
                                            className={`text-[13px] ${isRefreshingIp ? 'animate-spin' : ''}`}
                                        />
                                    </button>
                                )}
                            </span>
                        )}
                    </div>

                    {!disabled && (
                        <button
                            type="button"
                            disabled={isDetectingGps}
                            onClick={needsLocationConsent ? onAllowGpsConsent : onDetectGps}
                            className="h-7 px-2.5 rounded-full bg-primary/10 hover:bg-primary/15 text-primary text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                            title="Detect country using GPS for accurate local currency"
                        >
                            <AppIcon
                                name={isDetectingGps ? 'progress_activity' : 'my_location'}
                                className={`text-[13px] ${isDetectingGps ? 'animate-spin' : ''}`}
                            />
                            <span>{isDetectingGps ? 'Locating...' : 'Detect GPS'}</span>
                        </button>
                    )}
                </div>

                {needsLocationConsent && !detectedLocation && !disabled && (
                    <div className="p-2.5 rounded-xl bg-primary/6 border border-primary/20 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-on-surface-variant leading-snug">
                            Allow location access to auto-pick local currency while travelling? (Coordinates are never stored.)
                        </span>
                        <button
                            type="button"
                            onClick={onAllowGpsConsent}
                            className="px-2.5 py-1 rounded-lg bg-primary text-on-primary font-bold text-[11px] shrink-0 cursor-pointer"
                        >
                            Allow
                        </button>
                    </div>
                )}

                {isForeign && (
                    <div className="pt-1.5 border-t border-outline-variant/20 flex items-center justify-between gap-2 flex-wrap text-[11px]">
                        {!isEditingRate ? (
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => {
                                    setRateDraft(String(exchangeRate));
                                    setIsEditingRate(true);
                                }}
                                className="text-on-surface-variant hover:text-primary font-mono flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                title="Tap to adjust FX rate (e.g. bank/card rate)"
                            >
                                <span>
                                    1 {normSelected} = {formatAmountInCurrency(exchangeRate, normNative)}
                                </span>
                                {!disabled && <AppIcon name="edit" className="text-[12px]" />}
                            </button>
                        ) : (
                            <form onSubmit={handleSaveRate} className="flex items-center gap-1.5">
                                <span className="text-on-surface-variant font-mono">
                                    1 {normSelected} =
                                </span>
                                <input
                                    type="number"
                                    step="0.0001"
                                    min="0.0001"
                                    value={rateDraft}
                                    onChange={(e) => setRateDraft(e.target.value)}
                                    className="w-20 h-6 px-1.5 rounded-lg bg-surface-canvas border border-primary text-[11px] font-mono text-on-surface outline-none"
                                />
                                <button
                                    type="submit"
                                    className="h-6 px-2 rounded-lg bg-primary text-on-primary font-bold text-[10px] cursor-pointer"
                                >
                                    Apply
                                </button>
                            </form>
                        )}

                        {amountLogged > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-secondary/12 text-secondary font-mono font-bold">
                                ≈ {formatAmountInCurrency(convertedNative, normNative)}
                            </span>
                        )}
                    </div>
                )}
            </div>

            <CurrencyPickerSheet
                isOpen={showPicker}
                selectedCurrency={normSelected}
                nativeCurrency={normNative}
                onSelect={onChangeCurrency}
                onClose={() => setShowPicker(false)}
            />
        </>
    );
};

interface DualAmountProps {
    nativeAmount: number;
    originalAmount?: number | null;
    currency?: string | null;
    nativeCurrency?: string | null;
    primaryClassName?: string;
    secondaryClassName?: string;
    inline?: boolean;
}

export const DualAmount: React.FC<DualAmountProps> = ({
    nativeAmount,
    originalAmount,
    currency,
    nativeCurrency = 'INR',
    primaryClassName = 'font-bold font-mono text-on-surface',
    secondaryClassName = 'text-[10px] font-mono text-on-surface-variant',
    inline = false,
}) => {
    const normNative = normalizeCurrency(nativeCurrency, 'INR');
    const normCurr = normalizeCurrency(currency, normNative);
    const isForeign = normCurr !== normNative && originalAmount !== null && originalAmount !== undefined;

    if (!isForeign) {
        return (
            <span className={primaryClassName}>
                {formatAmountInCurrency(nativeAmount, normNative)}
            </span>
        );
    }

    if (inline) {
        return (
            <span className="inline-flex items-baseline gap-1 flex-wrap">
                <span className={primaryClassName}>
                    {formatAmountInCurrency(originalAmount!, normCurr)}
                </span>
                <span className={secondaryClassName}>
                    (≈ {formatAmountInCurrency(nativeAmount, normNative)})
                </span>
            </span>
        );
    }

    return (
        <span className="inline-flex flex-col items-end leading-tight">
            <span className={primaryClassName}>
                {formatAmountInCurrency(originalAmount!, normCurr)}
            </span>
            <span className={secondaryClassName}>
                ≈ {formatAmountInCurrency(nativeAmount, normNative)}
            </span>
        </span>
    );
};

interface CurrencyBreakdownItem {
    currency: string;
    originalAmount: number;
    nativeAmount: number;
    percentage: number;
    count: number;
}

interface CurrencyBreakdownStripProps {
    byCurrency?: CurrencyBreakdownItem[];
    nativeCurrency?: string;
    tone?: 'surface' | 'hero';
}

export const CurrencyBreakdownStrip: React.FC<CurrencyBreakdownStripProps> = ({
    byCurrency,
    nativeCurrency = 'INR',
    tone = 'surface',
}) => {
    const normNative = normalizeCurrency(nativeCurrency, 'INR');
    const items = byCurrency || [];
    const hasMulti =
        items.length > 1 || (items.length === 1 && normalizeCurrency(items[0].currency) !== normNative);

    if (!hasMulti) return null;

    return (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {items.map((c) => {
                const meta = getCurrencyMeta(c.currency);
                const isNative = meta.code === normNative;
                return (
                    <div
                        key={meta.code}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-mono shrink-0 flex items-center gap-1.5 border ${
                            tone === 'hero'
                                ? 'bg-white/12 border-white/20 text-white'
                                : 'bg-surface-card border-border-subtle text-on-surface shadow-2xs'
                        }`}
                    >
                        <span>{meta.flag}</span>
                        <span className="font-bold">
                            {formatAmountInCurrency(c.originalAmount, meta.code)}
                        </span>
                        {!isNative && (
                            <span className={tone === 'hero' ? 'text-white/75 text-[10px]' : 'text-on-surface-variant text-[10px]'}>
                                ≈ {formatAmountInCurrency(c.nativeAmount, normNative)}
                            </span>
                        )}
                    </div>
                );
            })}
        </div>
    );
};
