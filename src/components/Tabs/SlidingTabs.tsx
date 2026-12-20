import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { pulseTabPillStretch } from './tabMotion';

export type SlidingTabTone = 'primary' | 'secondary' | 'negative' | 'neutral';

export interface SlidingTabOption<T extends string = string> {
    id: T;
    label: string;
    icon?: string;
    badge?: React.ReactNode;
    tone?: SlidingTabTone;
    disabled?: boolean;
}

export interface SlidingTabsProps<T extends string = string> {
    options: readonly SlidingTabOption<T>[];
    value: T;
    onChange: (nextId: T) => void;
    ariaLabel: string;
    /** 'fill' uses equal-width columns; 'fit' sizes tabs dynamically to label width */
    layout?: 'fill' | 'fit';
    size?: 'xs' | 'sm' | 'md' | 'lg';
    rounded?: 'lg' | 'xl' | '2xl' | 'full';
    /** Enables horizontal overflow scrolling for variable-length tab sets */
    scrollable?: boolean;
    haptic?: 'selection' | 'light' | false;
    className?: string;
    trackClassName?: string;
    tabClassName?: string;
}

const SIZE_CLASSES: Record<NonNullable<SlidingTabsProps['size']>, string> = {
    xs: 'min-h-6.5 py-0.5 px-2 text-[10px] gap-1',
    sm: 'min-h-7.5 py-1 px-2.5 text-[11px] gap-1',
    md: 'min-h-9 py-1.5 px-3 text-xs gap-1.5',
    lg: 'min-h-10 py-1.5 px-3 text-xs gap-1.5',
};

const TRACK_ROUNDED_CLASSES: Record<NonNullable<SlidingTabsProps['rounded']>, string> = {
    lg: 'rounded-lg p-0.5',
    xl: 'rounded-xl p-1',
    '2xl': 'rounded-2xl p-1',
    full: 'rounded-full p-1',
};

const INDICATOR_ROUNDED_CLASSES: Record<NonNullable<SlidingTabsProps['rounded']>, string> = {
    lg: 'rounded-md',
    xl: 'rounded-lg',
    '2xl': 'rounded-xl',
    full: 'rounded-full',
};

const TONE_INDICATOR_CLASSES: Record<SlidingTabTone, string> = {
    primary:
        'bg-primary/15 backdrop-blur-md border border-primary/25 shadow-[0_2px_10px_rgba(6,95,70,0.12),inset_0_1px_0_rgba(255,255,255,0.68)]',
    secondary:
        'bg-secondary/15 backdrop-blur-md border border-secondary/30 shadow-[0_2px_10px_rgba(15,118,110,0.12),inset_0_1px_0_rgba(255,255,255,0.68)]',
    negative:
        'bg-negative/12 backdrop-blur-md border border-negative/25 shadow-[0_2px_10px_rgba(190,18,60,0.12),inset_0_1px_0_rgba(255,255,255,0.65)]',
    neutral:
        'bg-white/75 backdrop-blur-md border border-border-strong/80 shadow-[0_2px_8px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)]',
};

const TONE_TEXT_CLASSES: Record<SlidingTabTone, string> = {
    primary: 'text-primary font-bold',
    secondary: 'text-secondary font-bold',
    negative: 'text-negative font-bold',
    neutral: 'text-on-surface font-bold',
};

const GRID_COLS_CLASS: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-4',
    5: 'grid-cols-5',
};

export function SlidingTabs<T extends string = string>({
    options,
    value,
    onChange,
    ariaLabel,
    layout = 'fill',
    size = 'md',
    rounded = 'xl',
    scrollable = false,
    haptic = 'selection',
    className = '',
    trackClassName = '',
    tabClassName = '',
}: SlidingTabsProps<T>) {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const indicatorRef = useRef<HTMLDivElement | null>(null);
    const pillVisualRef = useRef<HTMLDivElement | null>(null);
    const tabRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
    const latestValueRef = useRef<T>(value);
    const lastRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
    const hasInitializedRef = useRef(false);

    const activeOption = options.find((opt) => opt.id === value);
    const activeTone: SlidingTabTone = activeOption?.tone ?? 'primary';

    const syncIndicator = useCallback((targetValue: T, mode: 'snap' | 'slide') => {
        const indicator = indicatorRef.current;
        const activeBtn = tabRefs.current[targetValue];
        if (!indicator || !activeBtn) {
            if (indicator) {
                indicator.style.opacity = '0';
            }
            lastRectRef.current = null;
            return;
        }

        const nextRect = {
            left: activeBtn.offsetLeft,
            top: activeBtn.offsetTop,
            width: activeBtn.offsetWidth,
            height: activeBtn.offsetHeight,
        };

        const prev = lastRectRef.current;
        if (
            prev &&
            prev.left === nextRect.left &&
            prev.top === nextRect.top &&
            prev.width === nextRect.width &&
            prev.height === nextRect.height &&
            indicator.style.opacity === '1'
        ) {
            return;
        }

        if (mode === 'snap') {
            indicator.style.transition = 'none';
        } else {
            indicator.style.transition = '';
        }

        indicator.style.width = `${nextRect.width}px`;
        indicator.style.height = `${nextRect.height}px`;
        indicator.style.transform = `translate3d(${nextRect.left}px, ${nextRect.top}px, 0)`;
        indicator.style.opacity = '1';
        lastRectRef.current = nextRect;

        if (mode === 'snap') {
            void indicator.offsetWidth;
            indicator.style.transition = '';
        } else if (prev) {
            pulseTabPillStretch(pillVisualRef.current, nextRect.left - prev.left);
        }
    }, []);

    useLayoutEffect(() => {
        latestValueRef.current = value;
        const shouldSlide = hasInitializedRef.current;
        syncIndicator(value, shouldSlide ? 'slide' : 'snap');
        hasInitializedRef.current = true;

        const activeBtn = tabRefs.current[value];
        if (shouldSlide && scrollable && activeBtn) {
            activeBtn.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
                inline: 'center',
            });
        }
    }, [options, scrollable, syncIndicator, value]);

    useEffect(() => {
        const trackEl = trackRef.current;
        const observer =
            typeof ResizeObserver !== 'undefined' && trackEl
                ? new ResizeObserver(() => {
                      syncIndicator(latestValueRef.current, hasInitializedRef.current ? 'slide' : 'snap');
                  })
                : null;

        if (observer && trackEl) {
            observer.observe(trackEl);
        }

        let cancelled = false;
        if (typeof document !== 'undefined' && document.fonts && document.fonts.status !== 'loaded') {
            void document.fonts.ready.then(() => {
                if (!cancelled) {
                    syncIndicator(latestValueRef.current, hasInitializedRef.current ? 'slide' : 'snap');
                }
            });
        }

        return () => {
            cancelled = true;
            observer?.disconnect();
        };
    }, [syncIndicator]);

    const selectTab = (nextId: T) => {
        if (nextId === value) return;
        if (haptic) {
            triggerHaptic(haptic);
        }
        onChange(nextId);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        const enabledIndices = options
            .map((opt, idx) => (!opt.disabled ? idx : -1))
            .filter((idx) => idx !== -1);
        if (enabledIndices.length === 0) return;

        const enabledPos = enabledIndices.indexOf(currentIndex);
        let targetIndex: number | null = null;

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            const nextPos = enabledPos === -1 ? 0 : (enabledPos + 1) % enabledIndices.length;
            targetIndex = enabledIndices[nextPos];
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            const prevPos =
                enabledPos === -1
                    ? enabledIndices.length - 1
                    : (enabledPos - 1 + enabledIndices.length) % enabledIndices.length;
            targetIndex = enabledIndices[prevPos];
        } else if (e.key === 'Home') {
            e.preventDefault();
            targetIndex = enabledIndices[0];
        } else if (e.key === 'End') {
            e.preventDefault();
            targetIndex = enabledIndices[enabledIndices.length - 1];
        }

        if (targetIndex !== null) {
            const targetOpt = options[targetIndex];
            if (targetOpt) {
                tabRefs.current[targetOpt.id]?.focus();
                selectTab(targetOpt.id);
            }
        }
    };

    const layoutContainerClass = scrollable
        ? 'flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full'
        : layout === 'fill'
          ? `grid ${GRID_COLS_CLASS[options.length] ?? 'auto-cols-fr grid-flow-col'} gap-1`
          : 'inline-flex items-center gap-1';

    return (
        <div
            ref={trackRef}
            role="tablist"
            aria-label={ariaLabel}
            aria-orientation="horizontal"
            className={`relative bg-surface-card-subtle/90 border border-border-subtle shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] ${TRACK_ROUNDED_CLASSES[rounded]} ${layoutContainerClass} ${trackClassName} ${className}`.trim()}
        >
            {/* Sliding Translucent Glass Pill Indicator */}
            <div
                ref={indicatorRef}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 z-0 opacity-0 spring-tab-indicator"
            >
                <div
                    ref={pillVisualRef}
                    className={`w-full h-full transition-colors duration-250 ${INDICATOR_ROUNDED_CLASSES[rounded]} ${TONE_INDICATOR_CLASSES[activeTone]}`}
                />
            </div>

            {options.map((tab, index) => {
                const isSelected = tab.id === value;
                const tone = tab.tone ?? 'primary';

                return (
                    <button
                        key={tab.id}
                        ref={(el) => {
                            tabRefs.current[tab.id] = el;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        disabled={tab.disabled}
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => selectTab(tab.id)}
                        onKeyDown={(e) => handleKeyDown(e, index)}
                        className={`relative z-10 flex items-center justify-center font-semibold whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-1 ${
                            scrollable || layout === 'fit' ? 'shrink-0' : 'min-w-0'
                        } ${INDICATOR_ROUNDED_CLASSES[rounded]} ${SIZE_CLASSES[size]} ${
                            tab.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                            isSelected
                                ? TONE_TEXT_CLASSES[tone]
                                : 'text-on-surface-variant/80 hover:text-on-surface'
                        } ${tabClassName}`.trim()}
                    >
                        {tab.icon && (
                            <AppIcon
                                name={tab.icon}
                                className={`${
                                    size === 'xs' ? 'text-[13px]' : size === 'sm' ? 'text-[14px]' : 'text-[16px]'
                                } shrink-0 transition-transform duration-200 ${
                                    isSelected ? 'scale-105' : ''
                                }`}
                            />
                        )}
                        <span className="truncate">{tab.label}</span>
                        {tab.badge}
                    </button>
                );
            })}
        </div>
    );
}

export default SlidingTabs;
