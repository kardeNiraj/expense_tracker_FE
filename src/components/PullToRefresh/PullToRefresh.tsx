import React, { useState, useEffect, useRef, useCallback } from 'react';
import { isBodyScrollLocked } from '../../utils/scrollLock';
import { AppIcon } from '../Icon/AppIcon';

export interface PullToRefreshProps {
    onRefresh: () => Promise<unknown> | void;
    children: React.ReactNode;
    disabled?: boolean;
    pullThreshold?: number;
    maxPull?: number;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({
    onRefresh,
    children,
    disabled = false,
    pullThreshold = 65,
    maxPull = 110,
}) => {
    const [pullY, setPullY] = useState(0);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isPulling, setIsPulling] = useState(false);

    const startYRef = useRef(0);
    const startXRef = useRef(0);
    const currentPullYRef = useRef(0);
    const canPullRef = useRef(false);
    const isPullingRef = useRef(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const progress = Math.min(1, pullY / pullThreshold);

    const getScrollTop = () => {
        return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    };

    const shouldBlockPullFromTarget = (target: EventTarget | null): boolean => {
        if (isBodyScrollLocked()) return true;
        if (!(target instanceof Element)) return false;

        let el: Element | null = target;
        while (el && el !== containerRef.current) {
            if (el instanceof HTMLElement) {
                if (
                    el.dataset.noPullRefresh === 'true' ||
                    el.getAttribute('role') === 'dialog' ||
                    el.getAttribute('aria-modal') === 'true'
                ) {
                    return true;
                }

                if (
                    el.tagName === 'TEXTAREA' ||
                    el.tagName === 'SELECT' ||
                    (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range')
                ) {
                    return true;
                }

                const style = window.getComputedStyle(el);
                if (style.position === 'fixed') {
                    return true;
                }

                if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                    const canScrollVertically = el.scrollHeight > el.clientHeight + 1;
                    if (
                        el.scrollTop > 0 ||
                        (canScrollVertically &&
                            (style.overscrollBehaviorY === 'contain' ||
                                style.overscrollBehaviorY === 'none'))
                    ) {
                        return true;
                    }
                }
            }
            el = el.parentElement;
        }

        return false;
    };

    const handleTouchStart = useCallback(
        (e: TouchEvent) => {
            if (disabled || isRefreshing || shouldBlockPullFromTarget(e.target)) {
                canPullRef.current = false;
                isPullingRef.current = false;
                return;
            }

            // Only consider pull-to-refresh if single touch and page is scrolled to the absolute top
            if (e.touches.length === 1 && getScrollTop() <= 2) {
                startYRef.current = e.touches[0].clientY;
                startXRef.current = e.touches[0].clientX;
                currentPullYRef.current = 0;
                canPullRef.current = true;
                isPullingRef.current = false;
            } else {
                canPullRef.current = false;
                isPullingRef.current = false;
            }
        },
        [disabled, isRefreshing]
    );

    const handleTouchMove = useCallback(
        (e: TouchEvent) => {
            if (!canPullRef.current || disabled || isRefreshing || isBodyScrollLocked() || e.touches.length !== 1) return;

            const currentY = e.touches[0].clientY;
            const currentX = e.touches[0].clientX;
            const diffY = currentY - startYRef.current;
            const diffX = currentX - startXRef.current;

            // 1. If not yet actively pulling:
            if (!isPullingRef.current) {
                // If moving UP (diffY <= 0), user wants to scroll DOWN normal page content.
                // Disarm immediately so native scrolling is never hindered!
                if (diffY <= 0) {
                    canPullRef.current = false;
                    return;
                }

                // If moving horizontally (diffX >= diffY), user is swiping tabs or cards. Disarm!
                if (Math.abs(diffX) >= diffY) {
                    canPullRef.current = false;
                    return;
                }

                // If page scrolled down in the meantime, disarm.
                if (getScrollTop() > 2) {
                    canPullRef.current = false;
                    return;
                }

                // Require intentional downward movement (> 8px and vertical dominant) before engaging
                if (diffY > 8 && diffY > Math.abs(diffX) * 1.3) {
                    isPullingRef.current = true;
                } else {
                    return;
                }
            }

            // 2. We are actively engaged in pulling down:
            if (isPullingRef.current) {
                if (diffY > 0) {
                    const distance = Math.min(maxPull, (diffY - 8) * 0.42);
                    currentPullYRef.current = distance;
                    setPullY(distance);
                    setIsPulling(true);

                    // Prevent native rubber-band conflict ONLY while actively pulling down
                    if (e.cancelable) {
                        e.preventDefault();
                    }
                } else {
                    // User pushed back up past the start point: cleanly cancel the reload gesture
                    currentPullYRef.current = 0;
                    setPullY(0);
                    setIsPulling(false);
                    isPullingRef.current = false;
                    canPullRef.current = false;
                    // NEVER call e.preventDefault() here so upward momentum can scroll normally
                }
            }
        },
        [disabled, isRefreshing, maxPull]
    );

    const handleTouchEnd = useCallback(async () => {
        const wasPulling = isPullingRef.current;
        const triggerY = currentPullYRef.current;

        canPullRef.current = false;
        isPullingRef.current = false;
        setIsPulling(false);
        currentPullYRef.current = 0;

        if (wasPulling && triggerY >= pullThreshold && !isRefreshing && !disabled) {
            setIsRefreshing(true);
            setPullY(48); // Hold spinner in view while refreshing
            try {
                if (navigator.vibrate) {
                    navigator.vibrate(15);
                }
                await onRefresh();
            } finally {
                setIsRefreshing(false);
                setPullY(0);
            }
        } else {
            // Cancelled or below threshold: smoothly animate back to top
            setPullY(0);
        }
    }, [pullThreshold, isRefreshing, disabled, onRefresh]);

    useEffect(() => {
        const target = containerRef.current || window;

        const onTouchStart = (e: TouchEvent) => handleTouchStart(e);
        const onTouchMove = (e: TouchEvent) => handleTouchMove(e);
        const onTouchEnd = () => handleTouchEnd();

        target.addEventListener('touchstart', onTouchStart as EventListener, { passive: true });
        target.addEventListener('touchmove', onTouchMove as EventListener, { passive: false });
        target.addEventListener('touchend', onTouchEnd as EventListener);
        target.addEventListener('touchcancel', onTouchEnd as EventListener);

        return () => {
            target.removeEventListener('touchstart', onTouchStart as EventListener);
            target.removeEventListener('touchmove', onTouchMove as EventListener);
            target.removeEventListener('touchend', onTouchEnd as EventListener);
            target.removeEventListener('touchcancel', onTouchEnd as EventListener);
        };
    }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

    return (
        <div ref={containerRef} className="relative w-full min-h-full">
            {/* Pull Indicator Pill */}
            <div
                className="fixed top-18 inset-x-0 flex justify-center z-30 pointer-events-none"
                style={{
                    transform: `translateY(${pullY > 0 || isRefreshing ? Math.min(pullY, 48) : -60}px)`,
                    opacity: pullY > 8 || isRefreshing ? 1 : 0,
                    transition: isPulling
                        ? 'none'
                        : 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease',
                }}
            >
                <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-container-highest/95 backdrop-blur-md border border-outline-variant/40 shadow-xl text-xs font-semibold text-on-surface">
                    <AppIcon
                        name={isRefreshing ? 'progress_activity' : progress >= 1 ? 'autorenew' : 'arrow_downward'}
                        className={`text-[18px] text-primary ${
                            isRefreshing ? 'animate-spin' : ''
                        }`}
                        style={{
                            transform: isRefreshing ? undefined : `rotate(${progress * 360}deg)`,
                            transition: isPulling ? 'none' : 'transform 0.15s',
                        }}
                    />
                    <span className="font-sans">
                        {isRefreshing
                            ? 'Refreshing data...'
                            : progress >= 1
                            ? 'Release to reload'
                            : 'Pull down to reload'}
                    </span>
                </div>
            </div>

            {/* Main Children */}
            {children}
        </div>
    );
};

export default PullToRefresh;
