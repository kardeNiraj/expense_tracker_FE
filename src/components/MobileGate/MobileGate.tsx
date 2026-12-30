import React, { useEffect, useState } from 'react';
import { ENV } from '../../config';
import { AppIcon } from '../Icon/AppIcon';

interface MobileGateProps {
    children: React.ReactNode;
    breakpoint?: number;
}

export const MobileGate: React.FC<MobileGateProps> = ({ children, breakpoint = ENV.DESKTOP_BREAKPOINT }) => {
    const [windowWidth, setWindowWidth] = useState<number>(() => {
        return typeof window !== 'undefined' ? window.innerWidth : 1024;
    });
    const [copied, setCopied] = useState(false);
    const [previewInDesktop, setPreviewInDesktop] = useState(false);

    useEffect(() => {
        const handleResize = () => {
            setWindowWidth(window.innerWidth);
        };

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handleCopyUrl = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // fallback if clipboard api fails
        }
    };

    // Calculate progress towards reaching mobile breakpoint
    const progressPercent = Math.min(
        100,
        Math.max(10, Math.round((breakpoint / Math.max(windowWidth, 1)) * 100))
    );

    return (
        <>
            {/* =========================================================================
                DESKTOP RESTRICTION SCREEN (Visible only on screens >= 768px via md:flex)
                Using pure CSS responsive classes so resizing responds with ZERO delay
               ========================================================================= */}
            <div
                className="hidden md:flex min-h-screen w-full relative overflow-hidden bg-surface-canvas text-on-surface flex-col items-center justify-center p-6 select-none"
                aria-label="Desktop screen blocker"
            >
                {/* Main Card */}
                <div className="relative z-10 max-w-lg w-full bg-surface-card border border-border-subtle rounded-2xl p-8 shadow-sm text-center">

                    {/* Status Pill Badge */}
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-surface-card-subtle border border-border-subtle text-primary text-xs font-mono font-medium mb-6">
                        <span className="w-2 h-2 rounded-full bg-primary" />
                        Mobile view
                    </div>

                    {/* Phone Frame */}
                    <div className="relative mx-auto mb-6 w-24 h-40 rounded-2xl border-2 border-border-strong bg-surface-card flex flex-col items-center justify-between p-2">
                        {/* Speaker Notch */}
                        <div className="w-8 h-1 bg-border-strong rounded-full" />

                        {/* Screen Content Preview */}
                        <div className="w-full flex-1 my-2 bg-surface-canvas rounded-lg flex flex-col items-center justify-center p-2 border border-border-subtle">
                            <svg
                                className="w-7 h-7 text-primary"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth="1.6"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"
                                />
                            </svg>
                            <span className="text-[10px] font-mono text-on-surface-variant mt-1">Ready</span>
                        </div>

                        {/* Home indicator bar */}
                        <div className="w-10 h-1 bg-border-strong rounded-full" />
                    </div>

                    {/* Headings */}
                    <h1 className="text-2xl font-semibold text-on-surface font-headline tracking-tight mb-2">
                        Open SplitNest on mobile
                    </h1>
                    <p className="text-on-surface-variant text-sm leading-relaxed mb-6">
                        SplitNest is laid out for mobile viewports below {breakpoint}px for quick pocket expense tracking.
                    </p>

                    {/* Live Responsive Resize Monitor */}
                    <div className="bg-neutral-50 border border-neutral-200/80 rounded-2xl p-4 mb-6 text-left">
                        <div className="flex items-center justify-between text-xs font-medium text-neutral-700 mb-2">
                            <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-secondary-500" />
                                Live Window Width
                            </span>
                            <span className="font-mono text-secondary-700 font-semibold">
                                {windowWidth}px <span className="text-neutral-400 font-normal">/ target &lt; {breakpoint}px</span>
                            </span>
                        </div>

                        {/* Progress Bar towards Mobile Width */}
                        <div className="w-full h-2 bg-border-subtle rounded-full overflow-hidden">
                            <div
                                className="h-full bg-primary transition-[width] duration-150 ease-out rounded-full"
                                style={{ width: `${progressPercent}%` }}
                            />
                        </div>

                        <p className="text-[11px] text-neutral-500 mt-2 flex items-center justify-between">
                            <span>Resize your browser narrower to trigger mobile mode</span>
                            <span className="font-mono text-primary-700 font-semibold">{progressPercent}%</span>
                        </p>
                    </div>

                    {/* Quick Action & Testing Tips */}
                    <div className="grid grid-cols-2 gap-3 text-left">
                        {/* Tip 1: DevTools */}
                        <div className="bg-neutral-50/80 border border-neutral-200/80 rounded-xl p-3 hover:border-neutral-300 transition-colors">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 mb-1">
                                <svg className="w-3.5 h-3.5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                                </svg>
                                DevTools Mode
                            </div>
                            <p className="text-[11px] text-neutral-600 leading-snug">
                                Press <kbd className="px-1 py-0.5 bg-neutral-200/90 border border-neutral-300/60 rounded text-[10px] text-neutral-800 font-mono">F12</kbd> or <kbd className="px-1 py-0.5 bg-neutral-200/90 border border-neutral-300/60 rounded text-[10px] text-neutral-800 font-mono">⌘+Opt+I</kbd> and toggle Device Mode (<kbd className="px-1 py-0.5 bg-neutral-200/90 border border-neutral-300/60 rounded text-[10px] text-neutral-800 font-mono">⌘+Shift+M</kbd>).
                            </p>
                        </div>

                        {/* Tip 2: Copy URL / Test on Phone */}
                        <div className="bg-neutral-50/80 border border-neutral-200/80 rounded-xl p-3 hover:border-neutral-300 transition-colors flex flex-col justify-between">
                            <div>
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 mb-1">
                                    <svg className="w-3.5 h-3.5 text-secondary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                                    </svg>
                                    Share Link
                                </div>
                                <p className="text-[11px] text-neutral-600 leading-snug">
                                    Copy current URL to open directly on your mobile browser.
                                </p>
                            </div>
                            <button
                                onClick={handleCopyUrl}
                                type="button"
                                className="mt-2 w-full py-1.5 px-2 rounded-lg bg-surface-card hover:bg-surface-card-subtle text-on-surface text-[11px] font-medium border border-border-strong hover:border-primary transition-colors flex items-center justify-center gap-1 cursor-pointer"
                            >
                                {copied ? (
                                    <>
                                        <svg className="w-3 h-3 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                                        </svg>
                                        <span className="text-primary font-semibold">Copied</span>
                                    </>
                                ) : (
                                    <>
                                        <svg className="w-3 h-3 text-on-surface-variant" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                        </svg>
                                        <span>Copy App Link</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Preview directly in desktop simulator */}
                    <button
                        onClick={() => setPreviewInDesktop(true)}
                        type="button"
                        className="w-full mt-4 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-2 hover:bg-primary-container transition-colors cursor-pointer"
                    >
                        <AppIcon name="smartphone" className="text-[18px]" />
                        <span>Preview in Mobile Frame</span>
                    </button>
                </div>

                {/* Footer note */}
                <div className="relative z-10 mt-6 text-xs text-neutral-500 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
                    <span>Auto-activates the instant screen width is reduced below {breakpoint}px</span>
                </div>
            </div>

            {/* Desktop Simulator View */}
            {previewInDesktop && (
                <div className="hidden md:flex fixed inset-0 z-50 bg-neutral-900/90 py-6 px-4 flex-col items-center justify-center">
                    <div className="w-full max-w-[420px] mb-2 flex items-center justify-between text-xs text-white/80 px-2">
                        <span className="flex items-center gap-1.5 font-medium">
                            <span className="w-2 h-2 rounded-full bg-primary-fixed" />
                            Mobile Simulator Mode
                        </span>
                        <button
                            type="button"
                            onClick={() => setPreviewInDesktop(false)}
                            className="hover:text-white underline cursor-pointer text-xs"
                        >
                            Exit Preview
                        </button>
                    </div>
                    <div
                        className="w-full max-w-[420px] h-[844px] max-h-[88vh] bg-surface rounded-[36px] shadow-2xl border-4 border-neutral-700 overflow-hidden relative flex flex-col no-scrollbar"
                        style={{ transform: 'translateZ(0)' }}
                    >
                        <div className="flex-1 overflow-y-auto no-scrollbar relative w-full h-full">
                            {children}
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================================
                MOBILE APPLICATION CONTAINER (Visible only on screens < 768px via md:hidden)
                Shows instantly upon resize, without any reload or delay
               ========================================================================= */}
            <div className="block md:hidden min-h-screen w-full">
                {children}
            </div>
        </>
    );
};

export default MobileGate;
