import React from 'react';
import { useExpense } from '../../context';
import { AppIcon, SlidingTabs } from '../../components';
import { pushTabPath } from '../../context/expenseStorage';
import { triggerHaptic } from '../../utils/haptics';

interface LegalPageProps {
    initialMode?: 'privacy' | 'terms';
}

interface LegalItemCardProps {
    title: string;
    children: React.ReactNode;
}

const LegalItemCard: React.FC<LegalItemCardProps> = ({ title, children }) => (
    <div className="p-3.5 rounded-xl bg-surface-canvas border border-border-subtle space-y-1">
        <span className="text-xs font-bold text-on-surface block font-headline">
            {title}
        </span>
        <p className="text-xs text-on-surface-variant leading-relaxed">
            {children}
        </p>
    </div>
);

interface SectionHeadingProps {
    index: string;
    icon: string;
    title: string;
}

const SectionHeading: React.FC<SectionHeadingProps> = ({ index, icon, title }) => (
    <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <AppIcon name={icon} className="text-[17px]" />
        </div>
        <div className="min-w-0">
            <span className="label-pill font-mono uppercase text-on-surface-variant block leading-none mb-0.5">
                Section {index}
            </span>
            <h2 className="font-headline text-sm font-bold text-on-surface leading-snug">
                {title}
            </h2>
        </div>
    </div>
);

export const LegalPage: React.FC<LegalPageProps> = ({ initialMode }) => {
    const { activeTab, setActiveTab } = useExpense();

    const mode: 'privacy' | 'terms' =
        activeTab === 'terms' || activeTab === 'privacy'
            ? activeTab
            : initialMode || 'privacy';

    const handleSwitchMode = (newMode: 'privacy' | 'terms') => {
        triggerHaptic('light');
        setActiveTab(newMode);
        pushTabPath(newMode);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleBack = () => {
        triggerHaptic('light');
        if (window.history.length > 1) {
            window.history.back();
        } else {
            setActiveTab('dashboard');
            pushTabPath('dashboard');
        }
    };

    return (
        <div className="w-full max-w-2xl mx-auto px-4 pt-4 pb-20 text-on-surface space-y-5">
            {/* Top Bar (DESIGN.md Level 1 surface-card pill) */}
            <div className="flex items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-card-subtle text-xs font-semibold text-on-surface transition-colors cursor-pointer border border-border-subtle shadow-[0_1px_2px_rgba(15,23,42,0.04)] active:scale-95"
                    aria-label="Go Back"
                >
                    <AppIcon name="arrow_back" className="text-[16px]" />
                    <span>Back</span>
                </button>

                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary label-pill font-mono uppercase tracking-wide">
                    <AppIcon name="verified_user" className="text-[13px]" />
                    <span>SplitNest Legal</span>
                </span>
            </div>

            {/* Emerald FinTech Hero Card */}
            <section className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-[#004532] via-[#065f46] to-[#0f766e] text-white shadow-md">
                <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
                <div className="absolute -left-8 -bottom-10 w-32 h-32 rounded-full bg-[#99efe5]/15 blur-2xl pointer-events-none" />
                <div className="relative z-10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="label-pill font-mono uppercase text-white/85">
                            {mode === 'privacy' ? 'Privacy & Data Protection' : 'Usage Agreement'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-white label-pill font-mono">
                            EFFECTIVE DEC 2026
                        </span>
                    </div>
                    <h1 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight text-white">
                        {mode === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
                    </h1>
                    <p className="text-xs text-white/85 leading-relaxed max-w-lg">
                        {mode === 'privacy'
                            ? 'Built on financial transparency: zero bank credential storage, zero GPS persistence, and strict room isolation.'
                            : 'Clear expectations for group expense ledgers, multi-currency estimates, and external UPI settlements.'}
                    </p>
                </div>
            </section>

            {/* Mode Switcher */}
            <SlidingTabs
                ariaLabel="Legal document section"
                size="md"
                rounded="2xl"
                value={mode}
                onChange={(next) => handleSwitchMode(next)}
                options={[
                    { id: 'privacy', label: 'Privacy Policy', icon: 'policy' },
                    { id: 'terms', label: 'Terms of Service', icon: 'gavel' },
                ]}
            />

            {/* Content Body */}
            {mode === 'privacy' ? (
                <article className="space-y-4 animate-in fade-in duration-200">
                    {/* 01 Overview */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="01"
                            icon="info"
                            title="Overview & Commitment"
                        />
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            SplitNest (&quot;we&quot;, &quot;our&quot;, or &quot;the app&quot;) is a group expense tracking,
                            bill splitting, and pairwise settlement ledger. Financial collaboration should be
                            private, transparent, and auditable. We never sell your personal data or share it
                            with advertisers or data brokers.
                        </p>
                    </section>

                    {/* 02 Information Collected */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="02"
                            icon="badge"
                            title="Information We Collect"
                        />
                        <div className="grid gap-2.5">
                            <LegalItemCard title="Account & Profile Information">
                                When creating an account, we collect your display name, email address, preferred
                                native currency, and an optional UPI ID for settlement routing. Passwords are
                                salted and hashed using cryptographic one-way functions; plain-text passwords are
                                never stored.
                            </LegalItemCard>
                            <LegalItemCard title="Google Sign-In (OAuth 2.0)">
                                If you sign in with Google, we read only your basic identity claims (Google User
                                ID, email address, display name, and avatar URL) to authenticate your session. We
                                do not access Google Drive, Gmail, Contacts, or search history.
                            </LegalItemCard>
                            <LegalItemCard title="Expense, Split & Multi-Currency Data">
                                We store room names, expense amounts, descriptions, categories, timestamps,
                                participant shares, currency codes, locked FX rate snapshots, and settlement states
                                inside your rooms to calculate balances and pairwise reductions.
                            </LegalItemCard>
                            <LegalItemCard title="Location & Currency Detection (Optional)">
                                To auto-select local travel currency, SplitNest may resolve your country via (1)
                                browser GPS if you explicitly allow it, (2) standard IP country lookup, or (3)
                                device timezone. <strong>Raw GPS coordinates are never stored in SplitNest
                                databases or server logs</strong>—only the derived ISO country/currency code is used.
                            </LegalItemCard>
                            <LegalItemCard title="Device & Push Telemetry">
                                To guard rooms against unauthorized claims, we store a random device identifier,
                                platform label, and IP addresses for rate limiting and abuse prevention. Web Push
                                endpoints are stored only when you explicitly enable alerts.
                            </LegalItemCard>
                        </div>
                    </section>

                    {/* 03 Financial Safety Highlight */}
                    <section className="rounded-2xl p-4 space-y-2.5 bg-primary/8 border border-primary/20">
                        <div className="flex items-center gap-2 text-primary font-bold text-sm font-headline">
                            <AppIcon name="lock" className="text-[18px]" />
                            <h2>03. Financial Safety — What We Never Collect</h2>
                        </div>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            SplitNest is a calculation ledger, <strong>not a payment gateway, wallet, or bank</strong>.
                            We never ask for, collect, or store:
                        </p>
                        <ul className="space-y-1.5 text-xs text-on-surface-variant pl-1">
                            <li className="flex items-center gap-2">
                                <AppIcon name="check_circle" className="text-[14px] text-primary shrink-0" />
                                <span>Bank account numbers or IFSC codes</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <AppIcon name="check_circle" className="text-[14px] text-primary shrink-0" />
                                <span>Credit, debit, or ATM card numbers, CVVs, or expiry dates</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <AppIcon name="check_circle" className="text-[14px] text-primary shrink-0" />
                                <span>Net banking passwords, UPI PINs, or SMS OTPs</span>
                            </li>
                        </ul>
                        <p className="text-xs text-on-surface-variant leading-relaxed pt-1">
                            All UPI payments launch external verified apps via{' '}
                            <code className="font-mono text-[11px] bg-surface-card px-1.5 py-0.5 rounded border border-border-subtle text-on-surface">
                                upi://pay
                            </code>{' '}
                            strictly between your bank and the recipient&apos;s bank.
                        </p>
                    </section>

                    {/* 04 How We Use Data */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="04"
                            icon="sync_alt"
                            title="How We Use Your Information"
                        />
                        <ul className="text-xs text-on-surface-variant space-y-1.5 list-disc list-inside pl-1 leading-relaxed">
                            <li>Calculate group spend, personal cross-room analytics, and pairwise settlements.</li>
                            <li>Convert international expenses to your configured native currency using locked FX snapshots.</li>
                            <li>Restrict room visibility and mutations exclusively to authenticated members.</li>
                            <li>Deliver transactional push alerts (new splits, payment confirmations, reminders).</li>
                            <li>Safeguard endpoints against brute-force logins and automated abuse.</li>
                        </ul>
                    </section>

                    {/* 05 Security & Retention */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="05"
                            icon="security"
                            title="Data Storage, Security & Retention"
                        />
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Data is stored in access-restricted MongoDB Atlas clusters with TLS encryption in transit
                            and AES-256 encryption at rest. Session tokens are HMAC-signed with automatic sliding
                            expiry on dormant devices (&gt;7 days inactivity). You can update your profile, revoke
                            location consent, archive rooms, or request data erasure at any time.
                        </p>
                    </section>
                </article>
            ) : (
                <article className="space-y-4 animate-in fade-in duration-200">
                    {/* 01 Acceptance */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="01"
                            icon="handshake"
                            title="Acceptance of Terms"
                        />
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            By accessing or using SplitNest (&quot;the App&quot;), you agree to be bound by these Terms of
                            Service. If you do not agree to these terms, discontinue use of the application.
                        </p>
                    </section>

                    {/* 02 Financial Disclaimer (Amber Tertiary) */}
                    <section className="rounded-2xl p-4 space-y-2.5 bg-tertiary/10 border border-tertiary/25">
                        <div className="flex items-center gap-2 text-tertiary font-bold text-sm font-headline">
                            <AppIcon name="warning" className="text-[18px]" />
                            <h2>02. Financial Disclaimer: Calculation Ledger Only</h2>
                        </div>
                        <div className="text-xs text-on-surface-variant space-y-2 leading-relaxed">
                            <p>
                                <strong>
                                    SplitNest is not a bank, licensed financial institution, payment gateway, or
                                    money transmitter.
                                </strong>
                            </p>
                            <p>
                                Marking a debt or split as &quot;settled&quot; records an informational ledger update
                                between members and does not constitute an escrow transfer or legal receipt. All real
                                payments execute outside SplitNest via your personal banking or UPI apps.
                            </p>
                            <p>
                                <strong>Multi-Currency &amp; FX Rates:</strong> Displayed exchange rates are
                                informational mid-market estimates and may differ from bank or card settlement rates.
                                You may override any FX rate manually before saving; SplitNest bears no liability for
                                FX conversion variances.
                            </p>
                        </div>
                    </section>

                    {/* 03 Accounts & Governance */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="03"
                            icon="person"
                            title="User Accounts & Room Governance"
                        />
                        <ul className="text-xs text-on-surface-variant space-y-1.5 list-disc list-inside pl-1 leading-relaxed">
                            <li>Maintain accurate account details and keep login credentials confidential.</li>
                            <li>Room creators (&quot;Owners&quot;) manage invite tokens, member roles, and room status (Active, Archived, Closed).</li>
                            <li>Do not share room QR invites or passcodes with unauthorized third parties.</li>
                            <li>Never impersonate another member or claim profiles that do not belong to you.</li>
                        </ul>
                    </section>

                    {/* 04 Prohibited Conduct */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="04"
                            icon="block"
                            title="Prohibited Conduct"
                        />
                        <ul className="text-xs text-on-surface-variant space-y-1.5 list-disc list-inside pl-1 leading-relaxed">
                            <li>Using the App for money laundering, fraudulent schemes, or unlawful transactions.</li>
                            <li>Bypassing rate limiters, HMAC token checks, or device authorization controls.</li>
                            <li>Scraping, reverse engineering, or running unauthorized automated bots against SplitNest APIs.</li>
                            <li>Injecting malicious scripts, corrupted payloads, or harmful code.</li>
                        </ul>
                    </section>

                    {/* 05 Intellectual Property */}
                    <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                        <SectionHeading
                            index="05"
                            icon="copyright"
                            title="Intellectual Property & Liability"
                        />
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            SplitNest, its UI system, algorithms, and brand assets belong to Niraj Karde and are
                            licensed to you strictly for personal expense management. The App is provided &quot;AS IS&quot;
                            without warranties; to the maximum extent permitted by law, SplitNest is not liable for
                            external bank outages, incorrect UPI transfers, or member disputes.
                        </p>
                    </section>
                </article>
            )}

            {/* Shared Contact Footer Card (Aligned with AboutPage) */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <span className="label-pill font-mono uppercase text-on-surface-variant block">
                            Questions &amp; Data Requests
                        </span>
                        <span className="text-sm font-bold text-on-surface font-headline">
                            Contact SplitNest Support
                        </span>
                    </div>
                    <a
                        href="mailto:nirajkarde01@gmail.com"
                        className="h-9 px-3.5 rounded-xl bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 hover:bg-primary-hover transition-colors shadow-xs"
                    >
                        <AppIcon name="mail" className="text-[15px]" />
                        <span>nirajkarde01@gmail.com</span>
                    </a>
                </div>
            </section>
        </div>
    );
};

export default LegalPage;
