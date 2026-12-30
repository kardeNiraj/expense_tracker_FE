import type { AppTab } from '../../context/ExpenseContextDef.ts';
import { APP_VERSION } from '../../config/appInfo.ts';

export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export interface WhatsNewHighlight {
    id: string;
    icon: string;
    title: string;
    description: string;
}

export const WHATS_NEW_HIGHLIGHTS: readonly WhatsNewHighlight[] = [
    {
        id: 'paper-ledger-ui',
        icon: 'receipt_long',
        title: 'Cleaner Paper-Ledger UI',
        description:
            'Calm daylight surfaces, crisp card borders, and consistent JetBrains Mono figures across every screen.',
    },
    {
        id: 'overview-hero',
        icon: 'dashboard',
        title: 'Updated Overview Hero & Summary',
        description:
            'Total room spend and active split count lead your room card, paired with a Net badge and To receive / You owe columns.',
    },
    {
        id: 'refreshed-sections',
        icon: 'insights',
        title: 'Refreshed Analytics, Personal & Profile',
        description:
            'Neutral paper summary cards across Analytics, Personal Ledger, and Loans, plus a dedicated Profile & Settings page.',
    },
];

export function getReleaseSeenStorageKey(version: string = APP_VERSION): string {
    const safeVersion = version.trim() || '2.1.0';
    return `splitnest_seen_release_v${safeVersion}`;
}

function resolveStorage(explicitStorage?: StorageLike | null): StorageLike | null {
    if (explicitStorage !== undefined) return explicitStorage;
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage;
        }
    } catch {
        // Ignore private-browsing storage restrictions
    }
    return null;
}

export function hasSeenRelease(
    version: string = APP_VERSION,
    explicitStorage?: StorageLike | null
): boolean {
    const storage = resolveStorage(explicitStorage);
    if (!storage) return true;
    try {
        return storage.getItem(getReleaseSeenStorageKey(version)) === 'true';
    } catch {
        return true;
    }
}

export function markReleaseSeen(
    version: string = APP_VERSION,
    explicitStorage?: StorageLike | null
): void {
    const storage = resolveStorage(explicitStorage);
    if (!storage) return;
    try {
        storage.setItem(getReleaseSeenStorageKey(version), 'true');
    } catch {
        // Ignore storage write errors
    }
}

export interface LaunchExperienceParams {
    isAuthenticated: boolean;
    bootSyncDone: boolean;
    isAuthLoading: boolean;
    isDeviceBlocked: boolean;
    hasRooms: boolean;
    activeTab: AppTab;
    hasCompletedOnboarding: boolean;
    hasSeenCurrentRelease: boolean;
    hasWhatsNewDeepLink?: boolean;
    tourRun: boolean;
    isTourGuideOpen: boolean;
    isWhatsNewOpen: boolean;
    hasPendingInvite: boolean;
}

export interface WhatsNewLaunchParams {
    hasWhatsNewParam: boolean;
    requestedVersion: string | null;
    requestedGroupId: string | null;
}

export function parseWhatsNewLaunchParams(search: string): WhatsNewLaunchParams {
    try {
        const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
        const rawFlag = (params.get('whatsNew') || '').trim().toLowerCase();
        const hasWhatsNewParam = rawFlag === '1' || rawFlag === 'true';
        const requestedVersion = params.get('version')?.trim() || null;
        const requestedGroupId = params.get('groupId')?.trim() || null;
        return {
            hasWhatsNewParam,
            requestedVersion,
            requestedGroupId,
        };
    } catch {
        return {
            hasWhatsNewParam: false,
            requestedVersion: null,
            requestedGroupId: null,
        };
    }
}

export type LaunchExperienceAction = 'none' | 'full_tour' | 'whats_new';

const NON_GUIDE_TABS: readonly AppTab[] = ['admin', 'about', 'privacy', 'terms'];

export function resolveLaunchExperience(params: LaunchExperienceParams): LaunchExperienceAction {
    if (
        !params.isAuthenticated ||
        !params.bootSyncDone ||
        params.isAuthLoading ||
        params.isDeviceBlocked ||
        !params.hasRooms ||
        params.hasPendingInvite ||
        params.tourRun ||
        params.isTourGuideOpen ||
        params.isWhatsNewOpen ||
        NON_GUIDE_TABS.includes(params.activeTab)
    ) {
        return 'none';
    }

    if (!params.hasCompletedOnboarding) {
        return 'full_tour';
    }

    if (params.hasWhatsNewDeepLink || !params.hasSeenCurrentRelease) {
        return 'whats_new';
    }

    return 'none';
}
