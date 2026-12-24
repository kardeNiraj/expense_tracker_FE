import type { Step } from 'react-joyride';
import type { AppTab } from '../../context/ExpenseContextDef';

export type TourSectionId =
    | 'full'
    | 'dashboard'
    | 'splits'
    | 'add'
    | 'analytics'
    | 'people'
    | 'groups'
    | 'personal';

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
        title: 'Overview & Balances',
        subtitle: 'Net standing, pending actions & recent spendings',
        icon: 'dashboard',
        targetTab: 'dashboard',
    },
    {
        id: 'splits',
        title: 'Splits & Settlements',
        subtitle: 'Filter active splits, mark payments & verify settlements',
        icon: 'call_split',
        targetTab: 'splits',
    },
    {
        id: 'add',
        title: 'Add Expense (Voice & OCR)',
        subtitle: 'Group splits, single expenses, Lent/IOUs, Voice Log & Receipt scan',
        icon: 'add_circle',
        targetTab: 'add',
    },
    {
        id: 'analytics',
        title: 'Analytics & Budgets',
        subtitle: 'Category donut, spending trends, budgets & PDF reports',
        icon: 'analytics',
        targetTab: 'analytics',
    },
    {
        id: 'people',
        title: 'Members & UPI',
        subtitle: 'Room members, 1-tap UPI copy & member balances',
        icon: 'group',
        targetTab: 'people',
    },
    {
        id: 'groups',
        title: 'Rooms & Invites',
        subtitle: 'Create rooms, join via SN-XXXX code or QR & manage members',
        icon: 'meeting_room',
        targetTab: 'groups',
    },
    {
        id: 'personal',
        title: 'Personal Ledger',
        subtitle: 'Cross-room spending, custom categories & auto-categorization',
        icon: 'account_balance_wallet',
        targetTab: 'personal',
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
                        'Track shared room expenses, split bills fairly, log IOUs, and settle up in seconds. Let’s take a quick 30-second tour!',
                },
                {
                    target: '[data-tour="header-room-switcher"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Room Switcher',
                    content:
                        'Tap here anytime to switch between your trips/rooms, create a new room, or join one with a code.',
                },
                {
                    target: '[data-tour="header-invite-qr"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Invite via QR Code',
                    content:
                        'Share your room’s invite QR or short code so friends can join and claim their name instantly.',
                },
                {
                    target: '[data-tour="header-personal-btn"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Personal Ledger (All Rooms)',
                    content:
                        'View your combined spending across every room and manage custom categories with smart keyword matching.',
                },
                {
                    target: '[data-tour="nav-tab-add"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Quick Add & Smart Shortcuts',
                    content:
                        'Tap + to log a split, expense, or Lent/IOU. Press & hold + for quick shortcuts like Voice Log and Receipt OCR.',
                },
                {
                    target: '[data-tour="nav-tab-splits"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Splits & Settlements',
                    content:
                        'See who owes whom, mark your payment as sent, and verify settlements with instant WhatsApp or push reminders.',
                },
                {
                    target: '[data-tour="nav-tab-analytics"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Analytics & Reports',
                    content:
                        'Explore category breakdowns, daily/monthly trends, room budgets, and export clean PDF summaries.',
                },
                {
                    target: '[data-tour="header-guide-btn"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Re-run Guides Anytime',
                    content:
                        'Need a refresher on any screen? Tap the ? button anytime to launch a guide for a specific section.',
                },
            ];

        case 'dashboard':
            return [
                {
                    target: '[data-tour="home-net-standing"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Your Net Standing',
                    content:
                        'See at a glance whether you are owed money overall or owe others in the active room.',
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
                        'Tap + to record a new expense or hold + to jump straight to Voice Log or Receipt Scanner.',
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
                        'Every shared split in this room appears here with pairwise settlement tracking and upfront contributions.',
                },
                {
                    target: '[data-tour="splits-filter-tabs"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Filter by Status',
                    content:
                        'Switch between All, Active (pending settlements), and Settled splits. Tap a participant avatar on any card to inspect their share.',
                },
            ];

        case 'add':
            return [
                {
                    target: '[data-tour="add-mode-tabs"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Choose Record Type',
                    content:
                        'Log a Group Split (equal or custom shares), a Single personal expense, or a Lent / IOU record.',
                },
                {
                    target: '[data-tour="add-smart-fill"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Voice Log & Receipt OCR',
                    content:
                        'Speak naturally (e.g. "Paid 450 for dinner with Rahul") or snap a receipt photo to auto-populate items and amounts.',
                },
                {
                    target: '[data-tour="add-amount"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Built-in Calculator & Amount',
                    content:
                        'Enter amounts directly or use the built-in calculator for discounts, taxes, or quick math before saving.',
                },
            ];

        case 'analytics':
            return [
                {
                    target: '[data-tour="analytics-header"]',
                    placement: 'bottom',
                    skipBeacon: true,
                    title: 'Analytics Scope & Filters',
                    content:
                        'Toggle between your personal share and the full room view, pick a time range or month, and export PDF reports.',
                },
                {
                    target: '[data-tour="analytics-categories"]',
                    placement: 'top',
                    skipBeacon: true,
                    title: 'Interactive Category Breakdown',
                    content:
                        'Tap any category slice or bar to filter the breakdown ledger below to just those transactions.',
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
                        'View everyone in the room, tap a member card to copy their UPI ID, or update your own UPI handle for fast settlements.',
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
                        'Start a new trip/house room with a target budget, or join an existing room using an SN-XXXX code or QR scan.',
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
                        'Track your total personal spend across all joined rooms, customize category icons/colors, and sync auto-categorization keywords.',
                },
            ];

        default:
            return [];
    }
}
