import React from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useExpense } from '../../context';
import { AppIcon } from '../Icon/AppIcon';
import { SPRING_SNAPPY } from '../Motion/motionPresets';

export const Toast: React.FC = () => {
    const { toast } = useExpense();

    return (
        <AnimatePresence>
            {toast.visible && (
                <m.div
                    role="status"
                    aria-live="polite"
                    initial={{ opacity: 0, y: -18, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -14, scale: 0.95 }}
                    transition={SPRING_SNAPPY}
                    className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] max-w-[90vw]"
                >
                    <div className="bg-inverse-surface text-inverse-on-surface px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 text-xs font-semibold tracking-wide border border-outline/30 backdrop-blur-md">
                        <AppIcon name={toast.icon || 'check_circle'} className="text-primary-fixed text-[18px]" />
                        <span>{toast.message}</span>
                    </div>
                </m.div>
            )}
        </AnimatePresence>
    );
};

export default Toast;
