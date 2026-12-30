import type { Step } from 'react-joyride';
import type { AppTab } from '../../context/ExpenseContextDef';

export type TourSectionId =
    | 'full'
    | 'whats_new'
    | 'dashboard'
    | 'splits'
    | 'add'
    | 'analytics'
    | 'people'
    | 'groups'
    | 'personal'
    | 'loans';

export interface TourSectionMeta {
    id: TourSectionId;
    title: string;
    subtitle: string;
    icon: string;
    targetTab?: AppTab;
}

export const TOUR_STORAGE_KEY = 'splitnest_tour_completed_v1';

export const TOUR_SECTIONS: TourSectionMeta[] = [
    {
        id: 'dashboard',
        title: 'Overview & Room Summary',
        subtitle: 'Total room spend, net badge, your spend & pending actions',
        icon: 'dashboard',
        targetTab: 'dashboard',
    },
    {
        id: 'splits',
        title: 'Splits & Settlements',
        subtitle: 'Status filters, avatar shares, Mark Paid & settlement verify',
        icon: 'call_split',
        targetTab: 'splits',
    },
    {
        id: 'add',
        title: 'Add Expense, Voice & OCR',
        subtitle: 'Splits, single spend, IOUs, auto travel FX, Voice & Receipt OCR',
        icon: 'add_circle',
        targetTab: 'add',
    },
    {
        id: 'analytics',
        title: 'Analytics & Budgets',
        subtitle: 'True spend bento, category donut, trends & PDF export',
        icon: 'analytics',
        targetTab: 'analytics',
    },
    {
        id: 'people',
        title: 'Members & UPI Directory',
        subtitle: '1-tap UPI ID copy and member payment handles',
        icon: 'group',
        targetTab: 'people',
    },
    {
        id: 'groups',
        title: 'Rooms & Invite Links',
        subtitle: 'Create rooms, join via SN-XXXX or QR & manage archives',
        icon: 'meeting_room',
        targetTab: 'groups',
    },
    {
        id: 'personal',
        title: 'Personal Ledger',
        subtitle: 'Cross-room native totals, custom categories & auto-tags',
        icon: 'account_balance_wallet',
        targetTab: 'personal',
    },
    {
        id: 'loans',
        title: 'Lending & IOUs',
        subtitle: 'Track money lent or borrowed, due dates & partial repayments',
        icon: 'handshake',
        targetTab: 'loans',
    },
];

export function hasCompletedFullTour(): boolean {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return true;
        return window.localStorage.getItem(TOUR_STORAGE_KEY) === 'true';
    } catch {
        return true;
    }
}

export function markFullTourCompleted(): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    } catch {
        // ignore storage errors
    }
}

export function getTourSteps(sectionId: TourSectionId): Step[] {
    switch (sectionId) {
        case 'full':
            return [
                {
                    target: 'body',
                    placement: 'center',
                    skipBeacon: true,
                    title: 'Welcome to SplitNest',
                    content:
                        'Track shared room expenses, split bills with custom shares or travel currency, manage IOUs, and settle via UPI.',
                },
                {
                    target: '[data-tour="header-room-switcher"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Room Switcher, Status & QR',
                    content:
                        'Tap here anytime to switch rooms, inspect archive status, share invite QRs, or scan a join/payment QR.',
                },
                {
                    target: '[data-tour="header-profile-btn"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Profile, Currency & Guides',
                    content:
                        'Open Profile & Settings for native currency, travel location settings, Personal Ledger, Lending & IOUs, UPI shortcuts, Offline Sync, and Section Guides.',
                },
                {
                    target: '[data-tour="nav-tab-add"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Quick Add, Voice & Receipt OCR',
                    content:
                        'Tap + to log a Group Split, Single expense, or Lent/IOU with auto travel currency. Press & hold + for Voice Log or Receipt OCR.',
                },
                {
                    target: '[data-tour="nav-tab-splits"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Splits & Settlement Flow',
                    content:
                        'Filter active splits, tap Mark Paid as a debtor, verify incoming payments, or share Collect QRs on WhatsApp.',
                },
                {
                    target: '[data-tour="nav-tab-analytics"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Analytics, Budgets & PDF Export',
                    content:
                        'Explore true personal spend, spending habits, interactive category breakdowns, and printable PDF reports.',
                },
                {
                    target: '[data-tour="header-profile-btn"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Replay Guides Anytime',
                    content:
                        'Need a refresher or want to check What’s New? Open Profile & Settings → Guides & App Info anytime.',
                },
            ];

        case 'whats_new':
            return [
                {
                    target: '[data-tour="home-net-standing"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Updated Overview Hero',
                    content:
                        'Total room spend and active splits now anchor the room card, paired with a compact Net badge top-right and To receive / You owe columns below.',
                },
                {
                    target: '[data-tour="header-room-switcher"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Focused Header & Room Switcher',
                    content:
                        'Switch rooms, check archive status, or scan join QR codes cleanly from one compact header menu.',
                },
                {
                    target: '[data-tour="nav-tab-analytics"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Refreshed Paper-Ledger Sections',
                    content:
                        'Analytics, Personal Ledger, and Loans now share calm paper-card summaries with crisp tabular financial figures.',
                },
                {
                    target: '[data-tour="header-profile-btn"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Dedicated Profile & Release Guide',
                    content:
                        'Open Profile & Settings anytime to customize categories, manage sync, or revisit What’s New and section guides.',
                },
            ];

        case 'dashboard':
            return [
                {
                    target: '[data-tour="home-net-standing"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Room Spend & Net Position',
                    content:
                        'See total room spend and active splits upfront, with your net position badge top-right and To receive vs. You owe clearly separated below.',
                },
                {
                    target: '[data-tour="home-spend-bento"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Your Spend & Month History',
                    content:
                        'Track your personal share and today’s spend. Tap Your spend anytime to open your month-by-month Spend History.',
                },
                {
                    target: '[data-tour="header-room-switcher"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Active Room Context',
                    content:
                        'Overview cards update automatically when you switch rooms here. Pull down anytime to sync fresh data.',
                },
                {
                    target: '[data-tour="nav-tab-add"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Log or Settle Fast',
                    content:
                        'Tap + to record a new expense, split, or IOU, or hold + to jump straight to Voice Log or Receipt Scanner.',
                },
            ];

        case 'splits':
            return [
                {
                    target: '[data-tour="splits-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Money Splitter',
                    content:
                        'Every shared split in this room appears here with custom shares, dual-currency settlement amounts, and upfront contributions.',
                },
                {
                    target: '[data-tour="splits-filter-tabs"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Status Filters & Avatar Shares',
                    content:
                        'Switch between All, Active, and Settled splits. Tap participant avatars to inspect individual shares or expand to Mark Paid, Remind, or Verify.',
                },
                {
                    target: '[data-tour="splits-share-bar"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'WhatsApp Debt Summary & Collect QRs',
                    content:
                        'Share the room debt summary to WhatsApp or generate shareable Collect QRs for members who owe you.',
                },
            ];

        case 'add':
            return [
                {
                    target: '[data-tour="add-mode-tabs"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Split, Single, or Lent / IOU',
                    content:
                        'Log a Group Split (equal, custom weights, or itemized receipt), a Single personal expense, or a Lent / IOU record.',
                },
                {
                    target: '[data-tour="add-smart-fill"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Voice Log & Receipt OCR',
                    content:
                        'Speak naturally (e.g. "Paid 450 for dinner with Rahul") or snap a receipt photo to extract items and assign shares.',
                },
                {
                    target: '[data-tour="add-currency-bar"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Auto Travel Currency & FX Rate',
                    content:
                        'Auto-detects your local country currency via GPS/IP while travelling, shows live FX conversion to your native currency, and lets you fine-tune rates.',
                },
                {
                    target: '[data-tour="add-amount"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Built-in Calculator & Amount',
                    content:
                        'Enter amounts directly, open the built-in calculator for discounts or tax math, and set exact payment dates below.',
                },
            ];

        case 'analytics':
            return [
                {
                    target: '[data-tour="analytics-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Scope, Filters & PDF Report',
                    content:
                        'Toggle between your personal view and full room analytics, filter by range or month, and export a printable PDF report.',
                },
                {
                    target: '[data-tour="analytics-hero"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'True Spend & Monthly Pace',
                    content:
                        'Compare true spend vs. paid upfront alongside daily burn rate, monthly projections, and multi-currency totals.',
                },
                {
                    target: '[data-tour="analytics-categories"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Interactive Category Donut',
                    content:
                        'Tap any category slice or bar to filter the Breakdown Ledger below to matching expenses.',
                },
            ];

        case 'people':
            return [
                {
                    target: '[data-tour="people-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Members & UPI Directory',
                    content:
                        'View everyone in the active room and refresh member UPI details directly from the server.',
                },
                {
                    target: '[data-tour="people-first-card"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: '1-Tap UPI Copy & Edit',
                    content:
                        'Tap any member card to copy their UPI ID for fast settlements, or update your own UPI handle right from your card.',
                },
            ];

        case 'groups':
            return [
                {
                    target: '[data-tour="groups-actions"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Create or Join Rooms',
                    content:
                        'Start a new trip or house room with a custom icon and target budget, or join an existing room using an SN-XXXX code or QR scan.',
                },
                {
                    target: '[data-tour="groups-list-header"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Room Lifecycles & Invites',
                    content:
                        'Filter Active, Archived, or Closed rooms, issue revocable invite links, or view retained read-only history from past rooms.',
                },
            ];

        case 'personal':
            return [
                {
                    target: '[data-tour="personal-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Cross-Room Personal Ledger',
                    content:
                        'View your total direct spend and split shares across all active and past rooms in your configured native currency.',
                },
                {
                    target: '[data-tour="personal-breakdown-header"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Categories, Colors & Auto-Tags',
                    content:
                        'Switch between By Category and By Room, manage custom icons and colors, or bulk-tag transactions with learned keywords.',
                },
            ];

        case 'loans':
            return [
                {
                    target: '[data-tour="loans-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Lending & IOUs',
                    content:
                        'Keep a personal ledger across contacts for money lent out or borrowed, complete with return-by dates and WhatsApp reminders.',
                },
                {
                    target: '[data-tour="loans-hero"]',
                    placement: 'auto',
                    skipBeacon: true,
                    title: 'Recovery Summary & Partial Payments',
                    content:
                        'Monitor total lent outstanding, net standing, and recovered totals, then record partial or full repayments on any IOU card.',
                },
            ];

        default:
            return [];
    }
}
