import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../../utils/haptics';

const HOLD_DELAY_MS = 450;
const MOVE_SLOP_PX = 9;
const AUTO_HIDE_AFTER_RELEASE_MS = 1700;
const VIEWPORT_PADDING_PX = 12;
const BUTTON_SELECTOR = 'button, [role="button"], a[href], [data-tooltip]';

interface TooltipState {
    id: number;
    text: string;
    anchorRect: {
        left: number;
        top: number;
        right: number;
        bottom: number;
        width: number;
        height: number;
    };
}

interface ComputedPosition {
    left: number;
    top: number;
    placement: 'top' | 'bottom';
    arrowOffsetX: number;
}

function resolveTooltipText(el: HTMLElement): string | null {
    const explicit = el.getAttribute('data-tooltip')?.trim();
    if (explicit) return explicit;

    const title = el.getAttribute('title')?.trim();
    if (title) return title;

    const ariaLabel = el.getAttribute('aria-label')?.trim();
    if (ariaLabel) return ariaLabel;

    const text = (el.innerText || el.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();

    if (!text || text.length > 72) return null;
    if (/^[^\p{L}\p{N}]+$/u.test(text)) return null;
    return text;
}

/**
 * Global touch-and-hold tooltip overlay for buttons across all screens.
 * Automatically yields to elements configured with custom long-press micro-actions
 * (`data-micro-action="true"`).
 */
export const TouchTooltipOverlay: React.FC = () => {
    const [tooltip, setTooltip] = useState<TooltipState | null>(null);
    const [position, setPosition] = useState<ComputedPosition | null>(null);
    const pillRef = useRef<HTMLDivElement | null>(null);

    const holdTimerRef = useRef<number | null>(null);
    const hideTimerRef = useRef<number | null>(null);
    const pointerInfoRef = useRef<{
        pointerId: number;
        startX: number;
        startY: number;
        element: HTMLElement;
        text: string;
        triggered: boolean;
    } | null>(null);
    const suppressClickRef = useRef<{ element: HTMLElement; until: number } | null>(null);
    const suppressContextUntilRef = useRef(0);
    const nextIdRef = useRef(1);

    useLayoutEffect(() => {
        if (!tooltip || !pillRef.current || typeof window === 'undefined') {
            setPosition(null);
            return;
        }

        const pillRect = pillRef.current.getBoundingClientRect();
        const vw = window.innerWidth;
        const { anchorRect } = tooltip;
        const anchorCenterX = anchorRect.left + anchorRect.width / 2;

        const halfWidth = pillRect.width / 2;
        const minCenter = VIEWPORT_PADDING_PX + halfWidth;
        const maxCenter = Math.max(minCenter, vw - VIEWPORT_PADDING_PX - halfWidth);
        const clampedCenterX = Math.min(maxCenter, Math.max(minCenter, anchorCenterX));

        const showBelow = anchorRect.top < pillRect.height + 24;
        const top = showBelow
            ? anchorRect.bottom + 10
            : Math.max(VIEWPORT_PADDING_PX, anchorRect.top - pillRect.height - 10);

        const rawArrowOffset = anchorCenterX - clampedCenterX;
        const maxArrowOffset = Math.max(0, halfWidth - 14);
        const arrowOffsetX = Math.max(-maxArrowOffset, Math.min(maxArrowOffset, rawArrowOffset));

        setPosition({
            left: clampedCenterX,
            top,
            placement: showBelow ? 'bottom' : 'top',
            arrowOffsetX,
        });
    }, [tooltip]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const clearHoldTimer = () => {
            if (holdTimerRef.current !== null) {
                window.clearTimeout(holdTimerRef.current);
                holdTimerRef.current = null;
            }
        };

        const clearHideTimer = () => {
            if (hideTimerRef.current !== null) {
                window.clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }
        };

        const dismissAll = () => {
            clearHoldTimer();
            clearHideTimer();
            pointerInfoRef.current = null;
            setTooltip(null);
        };

        const handlePointerDown = (e: PointerEvent) => {
            if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
            if (!e.isPrimary) {
                dismissAll();
                return;
            }

            const rawTarget = e.target instanceof Element ? e.target : null;
            if (!rawTarget) return;

            // Clear any previous tooltip immediately when touching elsewhere
            clearHideTimer();
            setTooltip(null);

            // Never interfere with inputs or explicitly opted-out widgets
            if (
                rawTarget.closest(
                    '[data-no-touch-tooltip="true"], input, textarea, select, [contenteditable="true"]'
                )
            ) {
                return;
            }

            // Precedence check: if a custom micro-action (e.g. SwipeableRow long-press or BottomNav + speed dial)
            // handles touch-and-hold on this subtree, let the micro-action run cleanly without showing a tooltip.
            if (rawTarget.closest('[data-micro-action="true"]')) {
                return;
            }

            const buttonEl = rawTarget.closest(BUTTON_SELECTOR) as HTMLElement | null;
            if (!buttonEl) return;

            const label = resolveTooltipText(buttonEl);
            if (!label) return;

            clearHoldTimer();
            const info = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                element: buttonEl,
                text: label,
                triggered: false,
            };
            pointerInfoRef.current = info;

            holdTimerRef.current = window.setTimeout(() => {
                const current = pointerInfoRef.current;
                if (!current || current.pointerId !== info.pointerId) return;
                if (!current.element.isConnected) return;

                current.triggered = true;
                suppressContextUntilRef.current = Date.now() + 900;
                suppressClickRef.current = {
                    element: current.element,
                    until: Date.now() + 700,
                };

                const rect = current.element.getBoundingClientRect();
                triggerHaptic('selection');
                setTooltip({
                    id: nextIdRef.current++,
                    text: current.text,
                    anchorRect: {
                        left: rect.left,
                        top: rect.top,
                        right: rect.right,
                        bottom: rect.bottom,
                        width: rect.width,
                        height: rect.height,
                    },
                });
            }, HOLD_DELAY_MS);
        };

        const handlePointerMove = (e: PointerEvent) => {
            const current = pointerInfoRef.current;
            if (!current || current.pointerId !== e.pointerId) return;

            const dist = Math.hypot(e.clientX - current.startX, e.clientY - current.startY);
            if (dist > MOVE_SLOP_PX) {
                clearHoldTimer();
                if (current.triggered) {
                    setTooltip(null);
                }
                pointerInfoRef.current = null;
            }
        };

        const handlePointerEnd = (e: PointerEvent) => {
            const current = pointerInfoRef.current;
            if (!current || current.pointerId !== e.pointerId) return;

            clearHoldTimer();
            const wasTriggered = current.triggered;
            if (wasTriggered) {
                suppressClickRef.current = {
                    element: current.element,
                    until: Date.now() + 450,
                };
                clearHideTimer();
                hideTimerRef.current = window.setTimeout(() => {
                    setTooltip(null);
                }, AUTO_HIDE_AFTER_RELEASE_MS);
            }
            pointerInfoRef.current = null;
        };

        const handleClickCapture = (e: MouseEvent) => {
            const suppress = suppressClickRef.current;
            if (!suppress) return;
            suppressClickRef.current = null;
            if (Date.now() > suppress.until) return;

            const target = e.target instanceof Node ? e.target : null;
            if (target && suppress.element.contains(target)) {
                e.preventDefault();
                e.stopPropagation();
            }
        };

        const handleContextMenuCapture = (e: MouseEvent) => {
            const current = pointerInfoRef.current;
            if (current || Date.now() < suppressContextUntilRef.current) {
                e.preventDefault();
            }
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                dismissAll();
            }
        };

        window.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
        window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
        window.addEventListener('pointerup', handlePointerEnd, { capture: true, passive: true });
        window.addEventListener('pointercancel', handlePointerEnd, { capture: true, passive: true });
        window.addEventListener('scroll', dismissAll, { capture: true, passive: true });
        window.addEventListener('click', handleClickCapture, true);
        window.addEventListener('contextmenu', handleContextMenuCapture, true);
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            dismissAll();
            window.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('pointermove', handlePointerMove, true);
            window.removeEventListener('pointerup', handlePointerEnd, true);
            window.removeEventListener('pointercancel', handlePointerEnd, true);
            window.removeEventListener('scroll', dismissAll, true);
            window.removeEventListener('click', handleClickCapture, true);
            window.removeEventListener('contextmenu', handleContextMenuCapture, true);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    if (!tooltip) return null;

    return (
        <div
            ref={pillRef}
            key={tooltip.id}
            role="tooltip"
            style={{
                left: position ? `${position.left}px` : `${tooltip.anchorRect.left + tooltip.anchorRect.width / 2}px`,
                top: position ? `${position.top}px` : `${Math.max(12, tooltip.anchorRect.top - 48)}px`,
                transform: 'translateX(-50%)',
                opacity: position ? 1 : 0,
            }}
            className="fixed z-120 pointer-events-none select-none max-w-[260px] px-3 py-1.5 rounded-xl bg-inverse-surface/95 text-inverse-on-surface border border-white/12 shadow-xl backdrop-blur-md text-[11px] font-medium leading-snug text-center transition-opacity duration-150"
        >
            <span>{tooltip.text}</span>
            {position && (
                <span
                    aria-hidden="true"
                    style={{
                        left: `calc(50% + ${position.arrowOffsetX}px)`,
                    }}
                    className={`absolute w-2.5 h-2.5 -translate-x-1/2 rotate-45 bg-inverse-surface/95 ${
                        position.placement === 'bottom'
                            ? '-top-1.5 border-l border-t border-white/12'
                            : '-bottom-1.5 border-r border-b border-white/12'
                    }`}
                />
            )}
        </div>
    );
};

export default TouchTooltipOverlay;
