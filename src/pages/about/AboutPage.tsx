import React from 'react';
import { useExpense } from '../../context';
import { AppIcon } from '../../components';
import { pushTabPath } from '../../context/expenseStorage';
import { triggerHaptic } from '../../utils/haptics';
import { APP_BUILD_DATE, APP_VERSION } from '../../config/appInfo';
import { getCurrencyMeta } from '../../utils/currencyUtils';

export const AboutPage: React.FC = () => {
    const { setActiveTab, currentDeviceId, showToast, user } = useExpense();
    const nativeMeta = getCurrencyMeta(user?.nativeCurrency || 'INR');

    const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia('(display-mode: standalone)').matches ||
            Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const shortDeviceId = currentDeviceId ? `#${currentDeviceId.slice(-8)}` : '—';

    const handleBack = () => {
        triggerHaptic('light');
        if (window.history.length > 1) {
            window.history.back();
        } else {
            setActiveTab('dashboard');
            pushTabPath('dashboard');
        }
    };

    const handleCopyVersion = async () => {
        const summary = `SplitNest v${APP_VERSION} (${APP_BUILD_DATE}) · ${
            isStandalone ? 'PWA' : 'Web'
        } · Device ${shortDeviceId}`;
        try {
            await navigator.clipboard.writeText(summary);
            triggerHaptic('success');
            showToast('App build info copied!', 'content_copy');
        } catch {
            showToast(`SplitNest v${APP_VERSION}`, 'info');
        }
    };

    const infoRows: { label: string; value: string; mono?: boolean }[] = [
        { label: 'Version', value: `v${APP_VERSION}`, mono: true },
        { label: 'Build Date', value: APP_BUILD_DATE, mono: true },
        { label: 'Runtime Mode', value: isStandalone ? 'Installed PWA' : 'Web Browser' },
        { label: 'Connectivity', value: isOnline ? 'Online · Synced' : 'Offline Mode' },
        { label: 'Device ID', value: shortDeviceId, mono: true },
        { label: 'Native Currency', value: `${nativeMeta.code} (${nativeMeta.symbol})` },
    ];

    const capabilities: { icon: string; title: string; desc: string }[] = [
        {
            icon: 'call_split',
            title: 'Pairwise Netting & Two-Step Verify',
            desc: 'Minimizes group transfers and tracks Paid -> Verified status cleanly.',
        },
        {
            icon: 'document_scanner',
            title: 'On-Device Receipt OCR & Voice Log',
            desc: 'Extract bill line items and log outlays hands-free without leaving the app.',
        },
        {
            icon: 'qr_code_2',
            title: 'UPI QR Cards & WhatsApp Summaries',
            desc: 'Generate personalized settle-up QRs and batch share group balances.',
        },
        {
            icon: 'shield_person',
            title: 'Multi-Room & Scoped Admin Control',
            desc: 'Isolated trip rooms with owner passcodes, role locks, and personal IOUs.',
        },
    ];

    return (
        <div className="w-full pb-8 text-on-surface space-y-5">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-card-subtle text-xs font-semibold text-on-surface transition-colors cursor-pointer border border-border-subtle active:scale-95"
                    aria-label="Go Back"
                >
                    <AppIcon name="arrow_back" className="text-[16px]" />
                    <span>Back</span>
                </button>

                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                    <AppIcon name="info" className="text-[13px]" />
                    <span>About SplitNest</span>
                </span>
            </div>

            {/* Hero App Identity Card */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                    <img
                        src="/pwa-192x192.png"
                        alt="SplitNest App Icon"
                        className="w-14 h-14 rounded-2xl shrink-0 shadow-xs"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="font-headline text-xl font-bold text-on-surface leading-tight">
                                SplitNest
                            </h1>
                            <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-[11px] font-mono font-bold">
                                v{APP_VERSION}
                            </span>
                        </div>
                        <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                            Offline-first group expense splitter, cross-room spend hub &amp; UPI settlement manager.
                        </p>
                    </div>
                </div>
            </section>

            {/* Build & Runtime Details */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-2">
                    <h2 className="font-headline font-bold text-sm text-on-surface">
                        Application Details
                    </h2>
                    <button
                        type="button"
                        onClick={() => void handleCopyVersion()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                        <AppIcon name="content_copy" className="text-[14px]" />
                        <span>Copy Build Info</span>
                    </button>
                </div>

                <div className="divide-y divide-border-subtle">
                    {infoRows.map((row) => (
                        <div
                            key={row.label}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                            <span className="text-on-surface-variant">{row.label}</span>
                            <span
                                className={`font-semibold text-on-surface text-right ${
                                    row.mono ? 'font-mono tabular-nums' : ''
                                }`}
                            >
                                {row.value}
                            </span>
                        </div>
                    ))}
                </div>
            </section>

            {/* Core Capabilities */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                <h2 className="font-headline font-bold text-sm text-on-surface">
                    What SplitNest Includes
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {capabilities.map((cap) => (
                        <div
                            key={cap.title}
                            className="p-3 rounded-xl bg-surface-canvas border border-border-subtle flex items-start gap-2.5"
                        >
                            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <AppIcon name={cap.icon} className="text-[17px]" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-xs font-bold text-on-surface leading-snug">
                                    {cap.title}
                                </h3>
                                <p className="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed">
                                    {cap.desc}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* Developer & Legal Links */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <span className="text-xs font-medium text-on-surface-variant block">
                            Built &amp; maintained by
                        </span>
                        <span className="text-sm font-bold text-on-surface">
                            Niraj Karde
                        </span>
                    </div>
                    <a
                        href="mailto:nirajkarde01@gmail.com"
                        className="h-9 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 hover:bg-primary-dark transition-colors"
                    >
                        <AppIcon name="mail" className="text-[15px]" />
                        <span>Support &amp; Feedback</span>
                    </a>
                </div>

                <div className="pt-2.5 border-t border-border-subtle flex items-center gap-3 text-xs">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('privacy');
                            pushTabPath('privacy');
                        }}
                        className="text-primary hover:underline font-semibold cursor-pointer"
                    >
                        Privacy Policy
                    </button>
                    <span className="text-on-surface-variant">•</span>
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('terms');
                            pushTabPath('terms');
                        }}
                        className="text-primary hover:underline font-semibold cursor-pointer"
                    >
                        Terms of Service
                    </button>
                </div>
            </section>
        </div>
    );
};

export default AboutPage;
