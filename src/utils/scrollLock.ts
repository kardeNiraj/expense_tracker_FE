import { useEffect } from 'react';

export interface ScrollLockDocument {
    documentElement: {
        style: {
            overflow: string;
            overscrollBehavior: string;
        };
    };
    body: {
        style: {
            overflow: string;
            position: string;
            top: string;
            left: string;
            right: string;
            width: string;
            overscrollBehavior: string;
        };
        dataset: Record<string, string | undefined>;
    };
}

export interface ScrollLockWindow {
    scrollY: number;
    pageYOffset?: number;
    scrollTo: (x: number, y: number) => void;
}

interface SavedScrollStyles {
    scrollY: number;
    htmlOverflow: string;
    htmlOverscrollBehavior: string;
    bodyOverflow: string;
    bodyPosition: string;
    bodyTop: string;
    bodyLeft: string;
    bodyRight: string;
    bodyWidth: string;
    bodyOverscrollBehavior: string;
}

export function createScrollLockController(
    resolveEnv?: () => { doc: ScrollLockDocument; win: ScrollLockWindow } | null
) {
    let lockCount = 0;
    let saved: SavedScrollStyles | null = null;

    const getEnv = () => {
        if (resolveEnv) return resolveEnv();
        if (typeof document === 'undefined' || typeof window === 'undefined') return null;
        return {
            doc: document as unknown as ScrollLockDocument,
            win: window as unknown as ScrollLockWindow,
        };
    };

    const acquire = () => {
        const env = getEnv();
        if (!env) return;

        lockCount += 1;
        if (lockCount > 1) return;

        const { doc, win } = env;
        const scrollY = win.scrollY ?? win.pageYOffset ?? 0;

        saved = {
            scrollY,
            htmlOverflow: doc.documentElement.style.overflow,
            htmlOverscrollBehavior: doc.documentElement.style.overscrollBehavior,
            bodyOverflow: doc.body.style.overflow,
            bodyPosition: doc.body.style.position,
            bodyTop: doc.body.style.top,
            bodyLeft: doc.body.style.left,
            bodyRight: doc.body.style.right,
            bodyWidth: doc.body.style.width,
            bodyOverscrollBehavior: doc.body.style.overscrollBehavior,
        };

        doc.documentElement.style.overflow = 'hidden';
        doc.documentElement.style.overscrollBehavior = 'none';
        doc.body.style.overflow = 'hidden';
        doc.body.style.position = 'fixed';
        doc.body.style.top = `-${scrollY}px`;
        doc.body.style.left = '0';
        doc.body.style.right = '0';
        doc.body.style.width = '100%';
        doc.body.style.overscrollBehavior = 'none';
        doc.body.dataset.scrollLocked = 'true';
    };

    const release = () => {
        if (lockCount === 0) return;
        lockCount -= 1;
        if (lockCount > 0) return;

        const env = getEnv();
        const prev = saved;
        saved = null;
        if (!env || !prev) return;

        const { doc, win } = env;
        doc.documentElement.style.overflow = prev.htmlOverflow;
        doc.documentElement.style.overscrollBehavior = prev.htmlOverscrollBehavior;
        doc.body.style.overflow = prev.bodyOverflow;
        doc.body.style.position = prev.bodyPosition;
        doc.body.style.top = prev.bodyTop;
        doc.body.style.left = prev.bodyLeft;
        doc.body.style.right = prev.bodyRight;
        doc.body.style.width = prev.bodyWidth;
        doc.body.style.overscrollBehavior = prev.bodyOverscrollBehavior;
        delete doc.body.dataset.scrollLocked;

        win.scrollTo(0, prev.scrollY);
    };

    return {
        acquire,
        release,
        isLocked: () => lockCount > 0,
        getLockCount: () => lockCount,
    };
}

const defaultScrollLock = createScrollLockController();

export const acquireBodyScrollLock = defaultScrollLock.acquire;
export const releaseBodyScrollLock = defaultScrollLock.release;
export const isBodyScrollLocked = defaultScrollLock.isLocked;

export function useBodyScrollLock(locked: boolean): void {
    useEffect(() => {
        if (!locked) return;
        acquireBodyScrollLock();
        return () => {
            releaseBodyScrollLock();
        };
    }, [locked]);
}
