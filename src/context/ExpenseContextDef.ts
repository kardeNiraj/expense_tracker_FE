import { createContext } from 'react';
import type { TourSectionId } from '../components/Tour/tourSteps';
import type {
    AuthConfigResponse,
    AuthResponse,
    AuthUser,
    DeviceStateResponse,
    GroupSummary,
} from '../api/types';

export type AppTab =
    | 'dashboard'
    | 'splits'
    | 'add'
    | 'analytics'
    | 'personal'
    | 'people'
    | 'loans'
    | 'groups'
    | 'profile'
    | 'admin'
    | 'about'
    | 'privacy'
    | 'terms';

export type AddIntent = 'group' | 'single' | 'lend' | 'voice' | 'scan';

export interface ClaimActionResult {
    ok: boolean;
    code?: string;
    message?: string;
}

export interface ExpenseContextType {
    // Auth & Multi-Room Context
    user: AuthUser | null;
    isAuthenticated: boolean;
    isAuthLoading: boolean;
    authConfig: AuthConfigResponse | null;
    groups: GroupSummary[];
    formerGroups: GroupSummary[];
    activeGroupId: string | null;
    activeGroup: GroupSummary | null;
    isFormerActiveGroup: boolean;
    isRoomArchived: boolean;
    isRoomClosed: boolean;
    isRoomReadOnly: boolean;
    pendingInviteCode: string | null;
    pendingRecoverToken: string | null;
    setActiveGroupId: (groupId: string | null) => void;
    setPendingInviteCode: (code: string | null) => void;
    clearPendingRecoverToken: () => void;
    completeAuthSession: (res: AuthResponse) => void;
    onJoinedOrCreatedGroup: (group: GroupSummary) => void;
    refreshAuthAndGroups: () => Promise<void>;
    logoutUser: () => void;

    // Member Identity & Device Guard
    activePerson: string;
    setActivePerson: (name: string) => void;
    claimedPerson: string | null;
    isDeviceClaimed: boolean;
    currentDeviceId: string;
    deviceState: DeviceStateResponse | null;
    personLocks: Record<string, boolean>;
    blockedPeopleForDevice: string[];
    isDeviceBlocked: boolean;
    accessRestrictionReason: string | null;
    claimProfile: (name: string) => Promise<ClaimActionResult>;
    requestClaimApproval: (name: string) => Promise<ClaimActionResult>;
    unlockProfileSwitch: (passcode: string) => Promise<boolean>;
    unlockRoomAdmin: () => Promise<{ ok: boolean; message?: string; roomCount?: number }>;
    unclaimDevice: () => Promise<boolean>;
    refreshDeviceStatus: () => Promise<void>;
    isSwitcherUnlocked: boolean;
    isAdminConsoleUnlocked: boolean;
    isGlobalAdmin: boolean;
    adminAllowedGroupIds: string[] | null;
    lockSwitcher: () => void;

    // Navigation & UI
    activeTab: AppTab;
    setActiveTab: (tab: AppTab) => void;
    focusedSplitId: string | null;
    setFocusedSplitId: (splitId: string | null) => void;
    addIntent: AddIntent | null;
    openAddWithIntent: (intent: AddIntent) => void;
    consumeAddIntent: () => void;
    toast: { message: string; icon?: string; visible: boolean };
    showToast: (message: string, icon?: string) => void;

    // Interactive App Tour & Section Guides
    tourRun: boolean;
    activeTourSection: TourSectionId;
    isTourGuideOpen: boolean;
    openTourGuide: () => void;
    closeTourGuide: () => void;
    isWhatsNewOpen: boolean;
    openWhatsNewModal: () => void;
    closeWhatsNewModal: () => void;
    startTour: (sectionId: TourSectionId) => void;
    finishTour: (sectionId: TourSectionId) => void;
}

export const ExpenseContext = createContext<ExpenseContextType | undefined>(undefined);
