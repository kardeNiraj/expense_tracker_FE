import React from 'react';
import {
    Joyride,
    EVENTS,
    STATUS,
    type Controls,
    type EventData,
    type TooltipRenderProps,
} from 'react-joyride';
import type { AppTab } from '../../context/ExpenseContextDef';
import { AppIcon } from '../Icon/AppIcon';
import { AnimatedSheet } from '../Motion/MotionPrimitives';
import {
    TOUR_SECTIONS,
    getTourSteps,
    type TourSectionId,
} from './tourSteps';

interface AppTourProps {
    run: boolean;
    sectionId: TourSectionId;
    onFinish: (sectionId: TourSectionId) => void;
}

const TourTooltip: React.FC<TooltipRenderProps> = ({
    continuous,
    index,
    isLastStep,
    size,
    step,
    backProps,
    closeProps,
    primaryProps,
    skipProps,
    tooltipProps,
}) => {
    return (
        <div
            {...tooltipProps}
            className="w-[min(320px,calc(100vw-24px))] rounded-2xl bg-surface-container-lowest border border-outline-variant/35 shadow-2xl p-4 text-on-surface"
        >
            <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
                        <AppIcon name="explore" className="text-[15px]" />
                    </span>
                    {step.title && (
                        <h3 className="text-sm font-bold text-on-surface font-headline leading-snug">
                            {step.title}
                        </h3>
                    )}
                </div>
                <button
                    {...closeProps}
                    type="button"
                    className="w-6 h-6 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                    <AppIcon name="close" className="text-[15px]" />
                </button>
            </div>

            <div className="text-xs text-on-surface-variant leading-relaxed mb-3.5 pl-7.5">
                {step.content}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-outline-variant/20">
                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-semibold text-on-surface-variant px-2 py-0.5 rounded-full bg-surface-container">
                        {index + 1} / {size}
                    </span>
                    {!isLastStep && (
                        <button
                            {...skipProps}
                            type="button"
                            className="text-[11px] font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                        >
                            Skip
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                    {index > 0 && (
                        <button
                            {...backProps}
                            type="button"
                            className="h-8 px-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold cursor-pointer transition-colors"
                        >
                            Back
                        </button>
                    )}
                    {continuous && (
                        <button
                            {...primaryProps}
                            type="button"
                            className="h-8 px-3.5 rounded-xl bg-primary hover:bg-primary/90 text-on-primary text-xs font-bold cursor-pointer transition-colors shadow-xs"
                        >
                            {isLastStep ? 'Done' : 'Next'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export const AppTour: React.FC<AppTourProps> = ({
    run,
    sectionId,
    onFinish,
}) => {
    const steps = React.useMemo(() => getTourSteps(sectionId), [sectionId]);

    const handleEvent = (data: EventData, controls: Controls) => {
        const { status, type, index } = data;
        if (
            status === STATUS.FINISHED ||
            status === STATUS.SKIPPED
        ) {
            onFinish(sectionId);
            return;
        }
        if (type === EVENTS.TARGET_NOT_FOUND) {
            // Gracefully skip conditional elements that are not currently rendered
            if (index + 1 >= steps.length) {
                onFinish(sectionId);
            } else {
                controls.next();
            }
        }
    };

    if (!run || steps.length === 0) return null;

    return (
        <Joyride
            key={`${sectionId}-${run ? 'on' : 'off'}`}
            steps={steps}
            run={run}
            continuous
            scrollToFirstStep
            tooltipComponent={TourTooltip}
            onEvent={handleEvent}
            options={{
                skipBeacon: true,
                overlayColor: 'rgba(15, 23, 42, 0.56)',
                spotlightPadding: 6,
                spotlightRadius: 16,
                scrollOffset: 96,
                scrollDuration: 260,
                targetWaitTimeout: 1500,
                zIndex: 120,
            }}
        />
    );
};

interface TourGuideModalProps {
    isOpen: boolean;
    activeTab: AppTab;
    onClose: () => void;
    onStartSectionTour: (sectionId: TourSectionId) => void;
    onOpenWhatsNew?: () => void;
}

function getSectionForTab(tab: AppTab): TourSectionId | null {
    switch (tab) {
        case 'dashboard':
        case 'splits':
        case 'add':
        case 'analytics':
        case 'people':
        case 'groups':
        case 'personal':
        case 'loans':
            return tab;
        default:
            return null;
    }
}

export const TourGuideModal: React.FC<TourGuideModalProps> = ({
    isOpen,
    activeTab,
    onClose,
    onStartSectionTour,
    onOpenWhatsNew,
}) => {
    const currentSectionId = getSectionForTab(activeTab);
    const currentSection = currentSectionId
        ? TOUR_SECTIONS.find((s) => s.id === currentSectionId)
        : null;

    const handleLaunch = (id: TourSectionId) => {
        onClose();
        onStartSectionTour(id);
    };

    return (
        <AnimatedSheet
            isOpen={isOpen}
            onClose={onClose}
            zIndexClass="z-100"
            backdropClassName="bg-black/50 backdrop-blur-xs"
            sheetClassName="w-full max-w-md bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/25 shadow-2xl overflow-hidden flex flex-col max-h-[86dvh]"
        >
                {/* Header */}
                <div className="px-4 py-3.5 border-b border-outline-variant/20 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                            <AppIcon name="explore" className="text-[20px]" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-sm font-bold text-on-surface font-headline truncate">
                                Interactive App Guides
                            </h2>
                            <p className="text-[11px] text-on-surface-variant truncate">
                                Replay the full walkthrough or tour any section
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close guides"
                        className="w-8 h-8 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center cursor-pointer"
                    >
                        <AppIcon name="close" className="text-[18px]" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-3.5 overflow-y-auto overscroll-contain space-y-3">
                    {/* Quick Action: Current Section + Full App Tour */}
                    <div className="space-y-2">
                        {currentSection && (
                            <button
                                type="button"
                                onClick={() => handleLaunch(currentSection.id)}
                                className="w-full p-3 rounded-2xl bg-primary text-on-primary flex items-center justify-between gap-3 cursor-pointer hover:bg-primary/95 active:scale-[0.99] transition-[transform,colors] shadow-2xs text-left"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                                        <AppIcon name={currentSection.icon} className="text-[20px]" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold truncate">
                                            Tour This Screen: {currentSection.title}
                                        </p>
                                        <p className="text-[11px] opacity-85 truncate">
                                            {currentSection.subtitle}
                                        </p>
                                    </div>
                                </div>
                                <AppIcon name="play_arrow" className="text-[20px] shrink-0" />
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => handleLaunch('full')}
                            className="w-full p-3 rounded-2xl bg-primary/10 hover:bg-primary/15 border border-primary/25 text-on-surface flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition-[transform,colors] text-left"
                        >
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                    <AppIcon name="route" className="text-[20px]" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-primary truncate">
                                        Full App Walkthrough
                                    </p>
                                    <p className="text-[11px] text-on-surface-variant truncate">
                                        Complete tour of rooms, quick add, splits &amp; analytics
                                    </p>
                                </div>
                            </div>
                            <AppIcon name="arrow_forward" className="text-[18px] text-primary shrink-0" />
                        </button>

                        {onOpenWhatsNew && (
                            <button
                                type="button"
                                onClick={() => {
                                    onClose();
                                    onOpenWhatsNew();
                                }}
                                className="w-full p-2.5 rounded-2xl bg-surface-container-low hover:bg-surface-container border border-border-subtle text-on-surface flex items-center justify-between gap-3 cursor-pointer transition-colors text-left"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                        <AppIcon name="auto_awesome" className="text-[17px]" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-on-surface truncate">
                                            What&apos;s New Highlights
                                        </p>
                                        <p className="text-[11px] text-on-surface-variant truncate">
                                            View release summary &amp; 30s UI tour
                                        </p>
                                    </div>
                                </div>
                                <AppIcon name="chevron_right" className="text-[17px] text-on-surface-variant shrink-0" />
                            </button>
                        )}
                    </div>

                    {/* Per-Section List */}
                    <div className="space-y-1.5 pt-1">
                        <p className="text-xs font-medium text-on-surface-variant px-1">
                            Section guides
                        </p>
                        {TOUR_SECTIONS.map((sec) => {
                            const isCurrent = sec.id === currentSectionId;
                            return (
                                <button
                                    key={sec.id}
                                    type="button"
                                    onClick={() => handleLaunch(sec.id)}
                                    className={`w-full p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 cursor-pointer transition-colors text-left ${
                                        isCurrent
                                            ? 'bg-surface-container border-primary/30'
                                            : 'bg-surface-card hover:bg-surface-container border-outline-variant/20'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-8 h-8 rounded-xl bg-surface-container-high text-primary flex items-center justify-center shrink-0">
                                            <AppIcon name={sec.icon} className="text-[18px]" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs font-bold text-on-surface truncate">
                                                    {sec.title}
                                                </span>
                                                {isCurrent && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/15 text-primary font-semibold">
                                                        Current
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-on-surface-variant truncate">
                                                {sec.subtitle}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="text-[11px] font-bold text-primary shrink-0 px-2 py-1 rounded-lg bg-primary/10">
                                        Guide
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
        </AnimatedSheet>
    );
};
