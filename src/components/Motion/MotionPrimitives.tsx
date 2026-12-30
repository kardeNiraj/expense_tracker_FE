import React from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { SPRING_SHEET } from './motionPresets';

interface AnimatedSheetProps {
    isOpen: boolean;
    onClose?: () => void;
    zIndexClass?: string;
    backdropClassName?: string;
    sheetClassName?: string;
    children: React.ReactNode;
}

/**
 * Reusable AnimatePresence modal / bottom-sheet wrapper with backdrop fade
 * and spring slide-up/scale transition on both open and close.
 */
export const AnimatedSheet: React.FC<AnimatedSheetProps> = ({
    isOpen,
    onClose,
    zIndexClass = 'z-60',
    backdropClassName = 'bg-black/60 backdrop-blur-xs',
    sheetClassName = 'w-full max-w-md bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl border border-outline-variant/30 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col',
    children,
}) => {
    useBodyScrollLock(isOpen);

    return (
        <AnimatePresence>
            {isOpen && (
                <m.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain ${backdropClassName}`}
                    onClick={onClose}
                >
                    <m.div
                        initial={{ opacity: 0, y: 36, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 28, scale: 0.97 }}
                        transition={SPRING_SHEET}
                        className={`overscroll-contain ${sheetClassName}`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {children}
                    </m.div>
                </m.div>
            )}
        </AnimatePresence>
    );
};
