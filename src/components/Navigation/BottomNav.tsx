import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpense } from '../../context';
import { SPRING_SNAPPY } from '../Motion/motionPresets';
import type { AppTab } from '../../context/ExpenseContextDef';
import { triggerHaptic } from '../../utils/haptics';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { AppIcon } from '../Icon/AppIcon';
import { pulseTabPillStretch } from '../Tabs/tabMotion';

export const BottomNav: React.FC = () => {
    const {
        activeTab,
        setActiveTab,
        isFormerActiveGroup,
        isRoomArchived,
        isRoomClosed,
        openAddWithIntent,
    } = useExpense();
    const { isOnline } = useOfflineSync();

    const [showSpeedDial, setShowSpeedDial] = useState(false);
    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const preventClickRef = useRef(false);
    const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
    const navTrackRef = useRef<HTMLDivElement | null>(null);
    const navIndicatorRef = useRef<HTMLDivElement | null>(null);
    const navPillVisualRef = useRef<HTMLDivElement | null>(null);
    const navTabRefs = useRef<Partial<Record<AppTab, HTMLButtonElement | null>>>({});
    const navTabContentRefs = useRef<Partial<Record<AppTab, HTMLSpanElement | null>>>({});
    const latestActiveTabRef = useRef<AppTab>(activeTab);
    const lastNavRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
    const hasNavIndicatorShownRef = useRef(false);

    // Close speed dial on Escape key
    useEffect(() => {
        if (!showSpeedDial) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setShowSpeedDial(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [showSpeedDial]);

    // Cleanup long-press timer on unmount
    useEffect(() => {
        return () => {
            if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
            }
        };
    }, []);

    const handleTabClick = (tabId: AppTab) => {
        triggerHaptic('light');
        if (showSpeedDial) {
            setShowSpeedDial(false);
        }
        setActiveTab(tabId);
    };

    const startLongPress = (clientX: number, clientY: number) => {
        touchStartPosRef.current = { x: clientX, y: clientY };
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
        }
        longPressTimerRef.current = setTimeout(() => {
            preventClickRef.current = true;
            triggerHaptic('medium');
            setShowSpeedDial(true);
        }, 400);
    };

    const cancelLongPress = () => {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (!touchStartPosRef.current) return;
        const touch = e.touches[0];
        const dist = Math.hypot(
            touch.clientX - touchStartPosRef.current.x,
            touch.clientY - touchStartPosRef.current.y
        );
        if (dist > 10) {
            cancelLongPress();
        }
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!touchStartPosRef.current) return;
        const dist = Math.hypot(
            e.clientX - touchStartPosRef.current.x,
            e.clientY - touchStartPosRef.current.y
        );
        if (dist > 10) {
            cancelLongPress();
        }
    };

    const handleAddClick = () => {
        if (preventClickRef.current) {
            preventClickRef.current = false;
            return;
        }
        if (showSpeedDial) {
            setShowSpeedDial(false);
            triggerHaptic('light');
            return;
        }
        handleTabClick('add');
    };

    const handleSelectIntent = (intent: 'group' | 'single' | 'lend' | 'voice' | 'scan') => {
        triggerHaptic('light');
        setShowSpeedDial(false);
        openAddWithIntent(intent);
    };

    const tabs: { id: AppTab; label: string; icon: string; title?: string; isAdd?: boolean }[] = [
        { id: 'dashboard', label: 'Overview', icon: 'dashboard', title: 'Overview · Net balances, action items & recent spends' },
        { id: 'splits', label: 'Splits', icon: 'pie_chart', title: 'Splits · Pairwise bills, exports & settlement status' },
        ...(!isFormerActiveGroup && !isRoomArchived && !isRoomClosed
            ? [{ id: 'add' as AppTab, label: 'Add', icon: 'add', isAdd: true }]
            : []),
        { id: 'analytics', label: 'Stats', icon: 'analytics', title: 'Stats · Category breakdown & monthly spending trends' },
        { id: 'people', label: 'People', icon: 'group', title: 'People · Room members & UPI payout IDs' },
    ];

    const hasAddTab = !isFormerActiveGroup && !isRoomArchived && !isRoomClosed;

    const syncNavIndicator = useCallback((targetTab: AppTab, allowSlide: boolean) => {
        const trackEl = navTrackRef.current;
        const indicator = navIndicatorRef.current;
        if (!trackEl || !indicator) return;

        const activeBtn = targetTab !== 'add' ? navTabRefs.current[targetTab] : null;
        const activeContent = targetTab !== 'add' ? navTabContentRefs.current[targetTab] : null;
        if (!activeBtn || !activeContent) {
            hasNavIndicatorShownRef.current = false;
            lastNavRectRef.current = null;
            indicator.style.opacity = '0';
            return;
        }

        const trackRect = trackEl.getBoundingClientRect();
        const contentRect = activeContent.getBoundingClientRect();
        const nextRect = {
            left: Math.round((contentRect.left - trackRect.left - trackEl.clientLeft + trackEl.scrollLeft) * 100) / 100,
            top: Math.round((contentRect.top - trackRect.top - trackEl.clientTop + trackEl.scrollTop) * 100) / 100,
            width: Math.round(contentRect.width * 100) / 100,
            height: Math.round(contentRect.height * 100) / 100,
        };

        const prev = lastNavRectRef.current;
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

        const shouldSlide = allowSlide && hasNavIndicatorShownRef.current;
        if (!shouldSlide) {
            indicator.style.transition = 'none';
        } else {
            indicator.style.transition = '';
        }

        indicator.style.width = `${nextRect.width}px`;
        indicator.style.height = `${nextRect.height}px`;
        indicator.style.transform = `translate3d(${nextRect.left}px, ${nextRect.top}px, 0)`;
        indicator.style.opacity = '1';
        lastNavRectRef.current = nextRect;

        if (!shouldSlide) {
            void indicator.offsetWidth;
            indicator.style.transition = '';
        } else if (prev) {
            pulseTabPillStretch(navPillVisualRef.current, nextRect.left - prev.left);
        }
        hasNavIndicatorShownRef.current = true;
    }, []);

    useLayoutEffect(() => {
        latestActiveTabRef.current = activeTab;
        syncNavIndicator(activeTab, true);
    }, [activeTab, hasAddTab, syncNavIndicator]);

    useEffect(() => {
        const trackEl = navTrackRef.current;
        const observer =
            typeof ResizeObserver !== 'undefined' && trackEl
                ? new ResizeObserver(() => {
                      syncNavIndicator(latestActiveTabRef.current, true);
                  })
                : null;

        if (observer && trackEl) {
            observer.observe(trackEl);
        }

        return () => observer?.disconnect();
    }, [syncNavIndicator]);

    const handleNavKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        const navIds = tabs.filter((t) => !t.isAdd).map((t) => t.id);
        const pos = navIds.indexOf(tabs[currentIndex]?.id);
        if (pos === -1) return;

        let targetId: AppTab | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            targetId = navIds[(pos + 1) % navIds.length];
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            targetId = navIds[(pos - 1 + navIds.length) % navIds.length];
        } else if (e.key === 'Home') {
            e.preventDefault();
            targetId = navIds[0];
        } else if (e.key === 'End') {
            e.preventDefault();
            targetId = navIds[navIds.length - 1];
        }

        if (targetId) {
            navTabRefs.current[targetId]?.focus();
            handleTabClick(targetId);
        }
    };

    return (
        <>
            {/* Backdrop overlay for quick options speed dial */}
            {showSpeedDial && (
                <div
                    className="fixed inset-0 z-45 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150 touch-none"
                    onClick={() => setShowSpeedDial(false)}
                    aria-hidden="true"
                />
            )}

            <nav
                aria-label="Bottom Navigation"
                className={`fixed bottom-0 inset-x-0 pb-safe bg-surface-container-lowest/95 backdrop-blur-xl border-t border-outline-variant/30 shadow-[0_-2px_12px_rgba(0,0,0,0.05)] transition-all ${
                    showSpeedDial ? 'z-50' : 'z-40'
                }`}
            >
                <div
                    ref={navTrackRef}
                    role="tablist"
                    aria-label="Primary Tabs"
                    aria-orientation="horizontal"
                    className="relative max-w-md mx-auto min-h-16 py-1 px-1.5 flex items-center justify-around"
                >
                    {/* Translucent Damped-Spring Sliding Indicator */}
                    <div
                        ref={navIndicatorRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 left-0 z-0 opacity-0 spring-tab-indicator"
                    >
                        <div
                            ref={navPillVisualRef}
                            className="w-full h-full rounded-2xl bg-primary/12 backdrop-blur-md border border-primary/25 shadow-[0_2px_10px_rgba(6,95,70,0.12),inset_0_1px_0_rgba(255,255,255,0.7)]"
                        />
                    </div>
                    {tabs.map((tab, index) => {
                        const isActive = activeTab === tab.id;

                        if (tab.isAdd) {
                            return (
                                <div key={tab.id} className="relative flex-1 min-w-0 flex flex-col items-center justify-center">
                                    {/* Quick Speed Dial Menu */}
                                    <AnimatePresence>
                                        {showSpeedDial && (
                                            <m.div
                                                role="menu"
                                                aria-label="Quick log options"
                                                initial={{ opacity: 0, y: 14, scale: 0.9 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                exit={{ opacity: 0, y: 10, scale: 0.92 }}
                                                transition={SPRING_SNAPPY}
                                                style={{ transformOrigin: 'bottom center' }}
                                                className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-64 bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-2 shadow-2xl space-y-1 z-50"
                                            >
                                            <div className="px-2.5 pt-1.5 pb-1 flex items-center justify-between border-b border-outline-variant/20 mb-1">
                                                <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider font-mono">
                                                    Quick Log
                                                </span>
                                                <span className="text-[10px] text-on-surface-variant">Hold to select</span>
                                            </div>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => handleSelectIntent('group')}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-surface-container-high transition-colors text-left group cursor-pointer"
                                            >
                                                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-primary/10 text-primary group-hover:bg-primary group-hover:text-on-primary transition-colors">
                                                    <AppIcon name="group" className="text-[20px]" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                                                        Group Split
                                                    </p>
                                                    <p className="text-[10px] text-on-surface-variant line-clamp-1">
                                                        Split bill with room members
                                                    </p>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => handleSelectIntent('single')}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-surface-container-high transition-colors text-left group cursor-pointer"
                                            >
                                                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-secondary/10 text-secondary group-hover:bg-secondary group-hover:text-on-secondary transition-colors">
                                                    <AppIcon name="receipt" className="text-[20px]" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-bold text-on-surface group-hover:text-secondary transition-colors">
                                                        Single Expense
                                                    </p>
                                                    <p className="text-[10px] text-on-surface-variant line-clamp-1">
                                                        Personal or unshared spending
                                                    </p>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => handleSelectIntent('lend')}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-surface-container-high transition-colors text-left group cursor-pointer"
                                            >
                                                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-primary/10 text-primary group-hover:bg-primary group-hover:text-on-primary transition-colors">
                                                    <AppIcon name="handshake" className="text-[20px]" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                                                        Lent / IOU
                                                    </p>
                                                    <p className="text-[10px] text-on-surface-variant line-clamp-1">
                                                        Track money lent or borrowed
                                                    </p>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                disabled={!isOnline}
                                                onClick={() => handleSelectIntent('voice')}
                                                className={`w-full flex items-center gap-3 p-2.5 rounded-2xl transition-colors text-left group ${
                                                    !isOnline
                                                        ? 'opacity-50 cursor-not-allowed'
                                                        : 'hover:bg-surface-container-high cursor-pointer'
                                                }`}
                                            >
                                                <div
                                                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                                                        !isOnline
                                                            ? 'bg-surface-container text-on-surface-variant'
                                                            : 'bg-primary/10 text-primary group-hover:bg-primary group-hover:text-on-primary'
                                                    }`}
                                                >
                                                    <AppIcon name={!isOnline ? 'cloud_off' : 'mic'} className="text-[20px]" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                                                            Voice Log
                                                        </p>
                                                        <span
                                                            className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold uppercase tracking-wider ${
                                                                !isOnline
                                                                    ? 'bg-outline-variant/25 text-on-surface-variant'
                                                                    : 'bg-primary/15 text-primary'
                                                            }`}
                                                        >
                                                            {!isOnline ? 'Offline' : 'Fast'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[10px] text-on-surface-variant line-clamp-1">
                                                        {!isOnline ? 'Requires internet connection' : 'Speak phrase to auto-fill'}
                                                    </p>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                role="menuitem"
                                                disabled={!isOnline}
                                                onClick={() => handleSelectIntent('scan')}
                                                className={`w-full flex items-center gap-3 p-2.5 rounded-2xl transition-colors text-left group ${
                                                    !isOnline
                                                        ? 'opacity-50 cursor-not-allowed'
                                                        : 'hover:bg-surface-container-high cursor-pointer'
                                                }`}
                                            >
                                                <div
                                                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                                                        !isOnline
                                                            ? 'bg-surface-container text-on-surface-variant'
                                                            : 'bg-secondary/10 text-secondary group-hover:bg-secondary group-hover:text-on-secondary'
                                                    }`}
                                                >
                                                    <AppIcon name={!isOnline ? 'cloud_off' : 'photo_camera'} className="text-[20px]" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="text-xs font-bold text-on-surface group-hover:text-secondary transition-colors">
                                                            Scan Receipt
                                                        </p>
                                                        <span
                                                            className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold uppercase tracking-wider ${
                                                                !isOnline
                                                                    ? 'bg-outline-variant/25 text-on-surface-variant'
                                                                    : 'bg-secondary/15 text-secondary'
                                                            }`}
                                                        >
                                                            {!isOnline ? 'Offline' : 'OCR'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[10px] text-on-surface-variant line-clamp-1">
                                                        {!isOnline ? 'Requires internet connection' : 'Camera viewfinder or bill photo'}
                                                    </p>
                                                </div>
                                            </button>

                                            <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-surface-container-lowest rotate-45 border-r border-b border-outline-variant/30" />
                                            </m.div>
                                        )}
                                    </AnimatePresence>

                                    <m.button
                                        whileTap={{ scale: 0.9 }}
                                        transition={SPRING_SNAPPY}
                                        type="button"
                                        data-micro-action="true"
                                        data-tour={`nav-tab-${tab.id}`}
                                        onClick={handleAddClick}
                                        onTouchStart={(e) => startLongPress(e.touches[0].clientX, e.touches[0].clientY)}
                                        onTouchMove={handleTouchMove}
                                        onTouchEnd={cancelLongPress}
                                        onTouchCancel={cancelLongPress}
                                        onMouseDown={(e) => {
                                            if (e.button === 0) startLongPress(e.clientX, e.clientY);
                                        }}
                                        onMouseMove={handleMouseMove}
                                        onMouseUp={cancelLongPress}
                                        onMouseLeave={cancelLongPress}
                                        className="w-full flex flex-col items-center justify-center gap-0.5 min-h-[44px] group cursor-pointer"
                                        aria-haspopup="menu"
                                        aria-expanded={showSpeedDial}
                                        title={showSpeedDial ? 'Tap to close' : 'Tap to add, hold for quick options'}
                                    >
                                        <div
                                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 ${
                                                showSpeedDial
                                                    ? 'bg-primary text-on-primary ring-4 ring-primary/20 scale-110 shadow-lg'
                                                    : isActive
                                                      ? 'bg-primary text-on-primary ring-2 ring-primary/30 scale-105 shadow-md'
                                                      : 'bg-primary-container text-on-primary-container group-hover:scale-105'
                                            }`}
                                        >
                                            <AppIcon
                                                name="add"
                                                className={`text-[22px] transition-transform duration-200 ${
                                                    showSpeedDial ? 'rotate-45' : ''
                                                }`}
                                            />
                                        </div>
                                        <span
                                            className={`text-[10px] font-semibold transition-colors ${
                                                showSpeedDial || isActive ? 'text-primary' : 'text-on-surface-variant'
                                            }`}
                                        >
                                            {showSpeedDial ? 'Close' : tab.label}
                                        </span>
                                    </m.button>
                                </div>
                            );
                        }

                        return (
                            <m.button
                                whileTap={{ scale: 0.93 }}
                                transition={SPRING_SNAPPY}
                                key={tab.id}
                                ref={(el) => {
                                    navTabRefs.current[tab.id] = el;
                                }}
                                type="button"
                                role="tab"
                                data-tour={`nav-tab-${tab.id}`}
                                aria-selected={isActive}
                                tabIndex={isActive || activeTab === 'add' ? 0 : -1}
                                title={tab.title}
                                onClick={() => handleTabClick(tab.id)}
                                onKeyDown={(e) => handleNavKeyDown(e, index)}
                                className={`relative z-10 flex-1 min-w-0 self-stretch flex items-center justify-center min-h-[48px] rounded-2xl transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-1 ${
                                    isActive
                                        ? 'text-primary font-bold'
                                        : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                            >
                                <span
                                    ref={(el) => {
                                        navTabContentRefs.current[tab.id] = el;
                                    }}
                                    className="inline-flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 min-w-[56px] max-w-full"
                                >
                                    <AppIcon
                                        name={tab.icon}
                                        className={`text-[21px] transition-transform duration-200 ${
                                            isActive ? 'scale-110' : ''
                                        }`}
                                    />
                                    <span className="text-[10px] font-medium tracking-tight truncate max-w-full">
                                        {tab.label}
                                    </span>
                                </span>
                            </m.button>
                        );
                    })}
                </div>
            </nav>
        </>
    );
};

export default BottomNav;
