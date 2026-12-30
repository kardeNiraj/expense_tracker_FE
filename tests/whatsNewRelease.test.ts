import assert from 'node:assert/strict';
import test from 'node:test';
import {
    WHATS_NEW_HIGHLIGHTS,
    getReleaseSeenStorageKey,
    hasSeenRelease,
    markReleaseSeen,
    parseWhatsNewLaunchParams,
    resolveLaunchExperience,
    type LaunchExperienceParams,
    type StorageLike,
} from '../src/components/Tour/whatsNewRelease.ts';
import { TOUR_SECTIONS, getTourSteps } from '../src/components/Tour/tourSteps.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
    snapshot: () => Record<string, string>;
} {
    const store = new Map<string, string>(Object.entries(initial));
    return {
        getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
        snapshot: () => Object.fromEntries(store.entries()),
    };
}

const baseParams: LaunchExperienceParams = {
    isAuthenticated: true,
    bootSyncDone: true,
    isAuthLoading: false,
    isDeviceBlocked: false,
    hasRooms: true,
    activeTab: 'dashboard',
    hasCompletedOnboarding: true,
    hasSeenCurrentRelease: false,
    tourRun: false,
    isTourGuideOpen: false,
    isWhatsNewOpen: false,
    hasPendingInvite: false,
};

test('new user sees full onboarding tour and not Whats New sheet', () => {
    const action = resolveLaunchExperience({
        ...baseParams,
        hasCompletedOnboarding: false,
        hasSeenCurrentRelease: false,
    });
    assert.equal(action, 'full_tour');
});

test('returning user who has not seen current version receives Whats New sheet', () => {
    const storage = createMemoryStorage({
        splitnest_tour_completed_v1: 'true',
        unrelated_user_key: 'keep-me',
    });

    assert.equal(hasSeenRelease('2.1.0', storage), false);

    const firstAction = resolveLaunchExperience({
        ...baseParams,
        hasCompletedOnboarding: true,
        hasSeenCurrentRelease: hasSeenRelease('2.1.0', storage),
    });
    assert.equal(firstAction, 'whats_new');

    // Dismissing marks only the release key and preserves onboarding & unrelated keys
    markReleaseSeen('2.1.0', storage);
    assert.equal(hasSeenRelease('2.1.0', storage), true);
    assert.deepEqual(storage.snapshot(), {
        splitnest_tour_completed_v1: 'true',
        unrelated_user_key: 'keep-me',
        [getReleaseSeenStorageKey('2.1.0')]: 'true',
    });

    // Subsequent launches do not auto-open What's New for the same version
    const secondAction = resolveLaunchExperience({
        ...baseParams,
        hasCompletedOnboarding: true,
        hasSeenCurrentRelease: hasSeenRelease('2.1.0', storage),
    });
    assert.equal(secondAction, 'none');

    // Next release version triggers cleanly again
    assert.equal(hasSeenRelease('2.2.0', storage), false);
    const nextReleaseAction = resolveLaunchExperience({
        ...baseParams,
        hasCompletedOnboarding: true,
        hasSeenCurrentRelease: hasSeenRelease('2.2.0', storage),
    });
    assert.equal(nextReleaseAction, 'whats_new');
});

test('guards suppress auto-launch during invites, non-app pages, or open guides', () => {
    assert.equal(
        resolveLaunchExperience({ ...baseParams, hasPendingInvite: true }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, activeTab: 'admin' }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, activeTab: 'about' }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, activeTab: 'privacy' }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, isTourGuideOpen: true }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, isWhatsNewOpen: true }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, tourRun: true }),
        'none'
    );
    assert.equal(
        resolveLaunchExperience({ ...baseParams, bootSyncDone: false }),
        'none'
    );
});

test('whats_new release highlights and Joyride steps match updated UI targets', () => {
    assert.equal(WHATS_NEW_HIGHLIGHTS.length, 3);
    assert.deepEqual(
        WHATS_NEW_HIGHLIGHTS.map((h) => h.title),
        [
            'Cleaner Paper-Ledger UI',
            'Updated Overview Hero & Summary',
            'Refreshed Analytics, Personal & Profile',
        ]
    );

    const whatsNewSteps = getTourSteps('whats_new');
    assert.equal(whatsNewSteps.length, 4);
    assert.deepEqual(
        whatsNewSteps.map((s) => s.target),
        [
            '[data-tour="home-net-standing"]',
            '[data-tour="header-room-switcher"]',
            '[data-tour="nav-tab-analytics"]',
            '[data-tour="header-profile-btn"]',
        ]
    );

    const dashboardMeta = TOUR_SECTIONS.find((s) => s.id === 'dashboard');
    assert.ok(dashboardMeta);
    assert.match(dashboardMeta.subtitle, /Total room spend/i);

    const dashboardSteps = getTourSteps('dashboard');
    assert.ok(dashboardSteps.length >= 4);
    assert.match(String(dashboardSteps[0].title), /Room Spend/i);
    assert.match(String(dashboardSteps[0].content), /Total room spend/i);

    // Every section listed in TOUR_SECTIONS has steps & includes the new Loans guide
    assert.ok(TOUR_SECTIONS.some((s) => s.id === 'loans'));
    for (const section of TOUR_SECTIONS) {
        const steps = getTourSteps(section.id);
        assert.ok(steps.length >= 2, `${section.id} should have at least 2 steps`);
    }
});

test('broadcast notification deep link handles seen returning users and protects new-user onboarding', () => {
    const parsed = parseWhatsNewLaunchParams('?whatsNew=1&version=2.1.0&groupId=grp_goa');
    assert.deepEqual(parsed, {
        hasWhatsNewParam: true,
        requestedVersion: '2.1.0',
        requestedGroupId: 'grp_goa',
    });

    // Returning user who already dismissed v2.1.0 still sees What's New when tapping the push notification
    assert.equal(
        resolveLaunchExperience({
            ...baseParams,
            hasCompletedOnboarding: true,
            hasSeenCurrentRelease: true,
            hasWhatsNewDeepLink: parsed.hasWhatsNewParam,
        }),
        'whats_new'
    );

    // Brand-new user tapping link still gets full onboarding instead of bypassing to What's New
    assert.equal(
        resolveLaunchExperience({
            ...baseParams,
            hasCompletedOnboarding: false,
            hasSeenCurrentRelease: false,
            hasWhatsNewDeepLink: parsed.hasWhatsNewParam,
        }),
        'full_tour'
    );
});
