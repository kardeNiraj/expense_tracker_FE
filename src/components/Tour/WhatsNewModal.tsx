import React from 'react';
import { APP_VERSION } from '../../config/appInfo';
import { AppIcon } from '../Icon/AppIcon';
import { AnimatedSheet } from '../Motion/MotionPrimitives';
import { WHATS_NEW_HIGHLIGHTS } from './whatsNewRelease';

interface WhatsNewModalProps {
    isOpen: boolean;
    onDismiss: () => void;
    onStartWhatsNewTour: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
    isOpen,
    onDismiss,
    onStartWhatsNewTour,
}) => {
    return (
        <AnimatedSheet
            isOpen={isOpen}
            onClose={onDismiss}
            zIndexClass="z-105"
            backdropClassName="bg-black/50 backdrop-blur-xs"
            sheetClassName="w-full max-w-md bg-surface-card rounded-t-3xl sm:rounded-3xl border border-border-subtle shadow-2xl overflow-hidden flex flex-col max-h-[86dvh]"
        >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-border-subtle flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
                        <AppIcon name="auto_awesome" className="text-[19px]" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h2 className="text-sm font-semibold text-on-surface font-headline truncate">
                                What&apos;s New in SplitNest
                            </h2>
                            <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-mono font-medium shrink-0">
                                v{APP_VERSION}
                            </span>
                        </div>
                        <p className="text-xs text-on-surface-variant truncate mt-0.5">
                            A smoother, calmer ledger layout—nothing moved out from under you
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Close What's New"
                    className="w-8 h-8 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                    <AppIcon name="close" className="text-[18px]" />
                </button>
            </div>

            {/* Highlights */}
            <div className="p-4 overflow-y-auto overscroll-contain space-y-2.5">
                {WHATS_NEW_HIGHLIGHTS.map((item) => (
                    <div
                        key={item.id}
                        className="p-3 rounded-2xl bg-surface-container-low border border-border-subtle flex items-start gap-3"
                    >
                        <div className="w-9 h-9 rounded-xl bg-surface-card border border-border-subtle text-primary flex items-center justify-center shrink-0 mt-0.5">
                            <AppIcon name={item.icon} className="text-[18px]" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="text-[13px] font-semibold text-on-surface font-headline leading-snug">
                                {item.title}
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed mt-0.5">
                                {item.description}
                            </p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3.5 border-t border-border-subtle bg-surface-card space-y-2 pb-safe">
                <button
                    type="button"
                    onClick={onStartWhatsNewTour}
                    className="w-full h-11 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-2xs"
                >
                    <AppIcon name="explore" className="text-[17px]" />
                    <span>Take 30s What&apos;s New Tour</span>
                </button>
                <button
                    type="button"
                    onClick={onDismiss}
                    className="w-full h-10 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface border border-border-subtle text-xs font-semibold flex items-center justify-center cursor-pointer transition-colors"
                >
                    Got it
                </button>
            </div>
        </AnimatedSheet>
    );
};

export default WhatsNewModal;
