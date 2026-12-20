/**
 * Pulses a subtle velocity-scaled horizontal stretch on the inner tab pill surface
 * while the outer indicator glides across the track, then settles cleanly back to 1.
 */
export function pulseTabPillStretch(el: HTMLElement | null, travelPx: number): void {
    if (!el || typeof el.animate !== 'function') return;
    const distance = Math.abs(travelPx);
    if (distance < 4) return;

    if (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
        return;
    }

    const stretchX = Number((1 + Math.min(0.26, 0.09 + distance / 1100)).toFixed(3));
    const squashY = Number((1 - (stretchX - 1) * 0.32).toFixed(3));

    el.animate(
        [
            { transform: 'scale3d(1, 1, 1)', offset: 0 },
            {
                transform: `scale3d(${stretchX}, ${squashY}, 1)`,
                offset: 0.34,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            },
            {
                transform: 'scale3d(0.97, 1.02, 1)',
                offset: 0.74,
                easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
            },
            { transform: 'scale3d(1, 1, 1)', offset: 1 },
        ],
        {
            duration: 390,
            fill: 'none',
        }
    );
}
