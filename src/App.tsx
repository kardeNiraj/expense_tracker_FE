import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { LazyMotion, domAnimation, MotionConfig, AnimatePresence, m } from 'motion/react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ExpenseProvider, useExpense } from './context';
import { getTabFromPathname } from './context/expenseStorage';
import {
    MobileGate,
    Header,
    BottomNav,
    Toast,
    TouchTooltipOverlay,
    InstallPrompt,
    PullToRefresh,
    PwaUpdatePrompt,
    JoinRoomModal,
    AppTour,
    TourGuideModal,
    WhatsNewModal,
    hasCompletedFullTour,
    hasSeenRelease,
    markReleaseSeen,
    parseWhatsNewLaunchParams,
    resolveLaunchExperience,
    PAGE_TRANSITION,
    AppBootSplash,
    AppShellSkeleton,
    SplitsSkeleton,
    AddPageSkeleton,
    PeopleSkeleton,
    ClaimIdentitySkeleton,
    AnalyticsSkeleton,
    AdminSkeleton,
    AppIcon,
} from './components';
import { apiFetch, queryKeys } from './api';
import Dashboard from './pages/home/index.tsx';
import { ENV } from './config';
import { APP_VERSION } from './config/appInfo';
import { setupQueryCachePersistence } from './utils/idbQueryCache';
import { processOfflineQueue } from './utils/offlineQueue';
import { syncPersistentDeviceId } from './utils/deviceIdentity';
import { getActiveGroupId, getUserToken } from './utils/authStorage';
import {
    resetPushSyncSession,
    syncExistingPushSubscription,
} from './utils/pushNotifications';

const SplitsPage = lazy(() => import('./pages/splits/index.tsx'));
const AddPage = lazy(() => import('./pages/add/index.tsx'));
const PeoplePage = lazy(() => import('./pages/people/index.tsx'));
const LoansPage = lazy(() => import('./pages/loans/index.tsx'));
const GroupsPage = lazy(() => import('./pages/groups/GroupsPage.tsx'));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage.tsx'));
const OnboardingScreen = lazy(() => import('./pages/onboarding/OnboardingScreen.tsx'));
const DeviceBlockedScreen = lazy(() => import('./pages/claim/DeviceBlockedScreen.tsx'));
const AnalyticsPage = lazy(() => import('./pages/analytics/index.tsx'));
const PersonalPage = lazy(() => import('./pages/personal/index.tsx'));
const AdminPage = lazy(() => import('./pages/admin/index.tsx'));
const AboutPage = lazy(() => import('./pages/about/AboutPage.tsx'));
const LegalPage = lazy(() => import('./pages/legal/LegalPage.tsx'));

const IDB_STARTUP_TIMEOUT_MS = 1200;
const STARTUP_SYNC_TIMEOUT_MS = 3000;
const RESUME_REFRESH_INTERVAL_MS = 45_000;

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            networkMode: 'offlineFirst',
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
            staleTime: ENV.QUERY_STALE_TIME_MS || 1000 * 60,
            gcTime: 1000 * 60 * 60 * 24 * 7, // 7 days cache retention
            retry: 1,
        },
        mutations: {
            networkMode: 'always',
        },
    },
});

function MainApp() {
    const {
        activeTab,
        setActiveTab,
        setFocusedSplitId,
        claimedPerson,
        isDeviceBlocked,
        isSwitcherUnlocked,
        isAdminConsoleUnlocked,
        isAuthenticated,
        isAuthLoading,
        groups,
        activeGroup,
        isFormerActiveGroup,
        pendingInviteCode,
        setActiveGroupId,
        refreshDeviceStatus,
        refreshAuthAndGroups,
        showToast,
        tourRun,
        activeTourSection,
        isTourGuideOpen,
        closeTourGuide,
        isWhatsNewOpen,
        openWhatsNewModal,
        closeWhatsNewModal,
        startTour,
        finishTour,
    } = useExpense();
    const queryClient = useQueryClient();
    const [bootSyncDone, setBootSyncDone] = useState<boolean>(() => !getUserToken());
    const bootSyncStartedRef = useRef(false);
    const hasShownStaleToastRef = useRef(false);
    const lastForegroundSyncRef = useRef(0);
    const autoTourTriggeredRef = useRef(false);

    // Launch either first-time onboarding OR the once-per-version What's New sheet for returning users
    useEffect(() => {
        if (autoTourTriggeredRef.current) return;

        const searchStr = typeof window !== 'undefined' ? window.location.search : '';
        const deepLink = parseWhatsNewLaunchParams(searchStr);
        const hasCompletedOnboarding = hasCompletedFullTour();
        const hasSeenCurrentRelease = hasSeenRelease(APP_VERSION);
        const action = resolveLaunchExperience({
            isAuthenticated,
            bootSyncDone,
            isAuthLoading,
            isDeviceBlocked,
            hasRooms: groups.length > 0 || Boolean(activeGroup),
            activeTab,
            hasCompletedOnboarding,
            hasSeenCurrentRelease,
            hasWhatsNewDeepLink: deepLink.hasWhatsNewParam,
            tourRun,
            isTourGuideOpen,
            isWhatsNewOpen,
            hasPendingInvite: Boolean(pendingInviteCode),
        });

        if (action === 'none') {
            if (
                isAuthenticated &&
                bootSyncDone &&
                !isAuthLoading &&
                !isDeviceBlocked &&
                (groups.length > 0 || Boolean(activeGroup)) &&
                hasCompletedOnboarding &&
                hasSeenCurrentRelease &&
                !deepLink.hasWhatsNewParam
            ) {
                autoTourTriggeredRef.current = true;
            }
            return;
        }

        autoTourTriggeredRef.current = true;
        if (deepLink.hasWhatsNewParam && typeof window !== 'undefined') {
            if (deepLink.requestedGroupId) {
                setActiveGroupId(deepLink.requestedGroupId);
            }
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('whatsNew');
            cleanUrl.searchParams.delete('version');
            window.history.replaceState(
                {},
                '',
                cleanUrl.pathname +
                    (cleanUrl.searchParams.toString() ? `?${cleanUrl.searchParams.toString()}` : '')
            );
        }

        const timerId = window.setTimeout(
            () => {
                if (action === 'full_tour') {
                    startTour('full');
                } else {
                    openWhatsNewModal();
                }
            },
            action === 'full_tour' ? 700 : 550
        );
        return () => window.clearTimeout(timerId);
    }, [
        activeGroup,
        activeTab,
        bootSyncDone,
        groups.length,
        isAuthLoading,
        isAuthenticated,
        isDeviceBlocked,
        isTourGuideOpen,
        isWhatsNewOpen,
        openWhatsNewModal,
        pendingInviteCode,
        setActiveGroupId,
        startTour,
        tourRun,
    ]);

    // Automatically check SW updates + fetch fresh data on cold start,
    // showing a skeleton first and warning the user if connectivity degrades.
    useEffect(() => {
        if (bootSyncDone || bootSyncStartedRef.current) return;
        bootSyncStartedRef.current = true;
        let active = true;

        const notifyStaleConnectivity = () => {
            if (hasShownStaleToastRef.current) return;
            hasShownStaleToastRef.current = true;
            showToast(
                'Connectivity issue — showing saved data, which may be stale.',
                'cloud_off'
            );
        };

        const runStartupSync = async () => {
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.ready
                    .then((reg) => reg.update())
                    .catch(() => {});
            }

            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                notifyStaleConnectivity();
                if (active) setBootSyncDone(true);
                return;
            }

            let timedOut = false;
            const syncPromise = (async () => {
                processOfflineQueue(queryClient).catch(() => {});
                const results = await Promise.allSettled([
                    refreshAuthAndGroups(),
                    refreshDeviceStatus(),
                    apiFetch('/health'),
                    queryClient.invalidateQueries({ refetchType: 'active' }),
                ]);
                const coreFailed = results.slice(0, 3).some((r) => r.status === 'rejected');
                return { coreFailed };
            })();

            const outcome = await Promise.race([
                syncPromise,
                new Promise<{ coreFailed: boolean; timedOut?: boolean }>((resolve) =>
                    window.setTimeout(() => {
                        timedOut = true;
                        resolve({ coreFailed: true, timedOut: true });
                    }, STARTUP_SYNC_TIMEOUT_MS)
                ),
            ]);

            if (!active) return;
            if (timedOut || outcome.coreFailed) {
                notifyStaleConnectivity();
            }
            lastForegroundSyncRef.current = Date.now();
            setBootSyncDone(true);
        };

        void runStartupSync();
        return () => {
            active = false;
        };
    }, [bootSyncDone, queryClient, refreshAuthAndGroups, refreshDeviceStatus, showToast]);

    // Auto-refresh quietly when returning to the PWA from background after >45s
    useEffect(() => {
        const handleVisibilitySync = () => {
            if (document.visibilityState !== 'visible') return;
            const now = Date.now();
            if (now - lastForegroundSyncRef.current < RESUME_REFRESH_INTERVAL_MS) return;
            lastForegroundSyncRef.current = now;

            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                showToast(
                    'Offline mode — displayed data might be stale due to connectivity issues.',
                    'cloud_off'
                );
                return;
            }

            processOfflineQueue(queryClient).catch(() => {});
            void queryClient.invalidateQueries({ refetchType: 'active' });
        };

        document.addEventListener('visibilitychange', handleVisibilitySync);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilitySync);
        };
    }, [queryClient, showToast]);

    useEffect(() => {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
            return;
        }

        const handleSwMessage = (event: MessageEvent) => {
            const msg = event.data as
                | {
                      type?: string;
                      url?: string;
                      splitId?: string | null;
                      notificationType?: string | null;
                  }
                | undefined;

            if (!msg?.type) return;

            if (msg.type === 'NAVIGATE_TO' && msg.url) {
                try {
                    const parsed = new URL(msg.url, window.location.origin);
                    const urlGroupId = parsed.searchParams.get('groupId');
                    if (urlGroupId) {
                        setActiveGroupId(urlGroupId);
                    }
                    const whatsNewParams = parseWhatsNewLaunchParams(parsed.search);
                    const isWhatsNewPush =
                        msg.notificationType === 'RELEASE_ANNOUNCEMENT' ||
                        whatsNewParams.hasWhatsNewParam;

                    if (isWhatsNewPush) {
                        parsed.searchParams.delete('whatsNew');
                        parsed.searchParams.delete('version');
                        setActiveTab('dashboard');
                        if (!isDeviceBlocked && hasCompletedFullTour()) {
                            openWhatsNewModal();
                        }
                    } else {
                        setActiveTab(getTabFromPathname(parsed.pathname));
                    }

                    const urlSplitId = parsed.searchParams.get('splitId');
                    const targetSplitId = msg.splitId || urlSplitId || null;
                    if (targetSplitId) {
                        setFocusedSplitId(targetSplitId);
                    }
                    const nextSearch = parsed.searchParams.toString();
                    window.history.pushState(
                        {},
                        '',
                        parsed.pathname + (nextSearch ? `?${nextSearch}` : '')
                    );
                    window.dispatchEvent(new Event('popstate'));
                } catch {
                    if (msg.splitId) {
                        setActiveTab('splits');
                        setFocusedSplitId(msg.splitId);
                    }
                }
            } else if (msg.type === 'NAVIGATE_TO' && msg.splitId) {
                setActiveTab('splits');
                setFocusedSplitId(msg.splitId);
            }

            if (msg.type === 'PUSH_RECEIVED' || msg.type === 'NAVIGATE_TO') {
                void queryClient.invalidateQueries({ queryKey: ['splits'] });
                void queryClient.invalidateQueries({ queryKey: ['spendings'] });
                void queryClient.invalidateQueries({ queryKey: ['analytics'] });
                void queryClient.invalidateQueries({ queryKey: ['admin'] });
                void queryClient.invalidateQueries({ queryKey: ['device', 'me'] });
            }

            if (msg.type === 'PUSH_SUBSCRIPTION_CHANGED') {
                resetPushSyncSession();
                void syncExistingPushSubscription({
                    person: claimedPerson,
                    force: true,
                });
                void queryClient.invalidateQueries({ queryKey: queryKeys.pushStatus() });
            }
        };

        navigator.serviceWorker.addEventListener('message', handleSwMessage);
        return () => {
            navigator.serviceWorker.removeEventListener('message', handleSwMessage);
        };
    }, [
        claimedPerson,
        isDeviceBlocked,
        openWhatsNewModal,
        queryClient,
        setActiveGroupId,
        setActiveTab,
        setFocusedSplitId,
    ]);

    const handleGlobalRefresh = async () => {
        try {
            // Check for newly deployed Service Worker updates when pulling down
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.ready.then((reg) => reg.update()).catch(() => {});
            }

            // Flush any pending queued operations in the background
            processOfflineQueue(queryClient).catch(() => {});

            // Trigger non-blocking auth & device heartbeats
            void refreshAuthAndGroups();
            void refreshDeviceStatus();

            // Refetch all active screen queries directly in parallel
            const activeRefreshPromise = queryClient.invalidateQueries({
                refetchType: 'active',
            });

            // Cap the pull-to-refresh hold time to 1.5s for instant snappy feel
            await Promise.race([
                activeRefreshPromise,
                new Promise((resolve) => setTimeout(resolve, 1500)),
            ]);

            showToast('Refreshed latest SplitNest data!', 'sync');
        } catch {
            showToast('Refreshed!', 'sync');
        }
    };

    if (!bootSyncDone && activeTab !== 'privacy' && activeTab !== 'terms' && activeTab !== 'about') {
        return (
            <div className="min-h-screen w-full bg-surface-canvas text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <AppShellSkeleton syncLabel="Syncing latest data..." />
                <Toast />
            </div>
        );
    }

    if (isDeviceBlocked && !isSwitcherUnlocked) {
        return (
            <div className="min-h-screen w-full bg-surface-canvas text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <Suspense fallback={<ClaimIdentitySkeleton />}>
                    <DeviceBlockedScreen />
                </Suspense>
                <Toast />
            </div>
        );
    }

    // About, Privacy Policy, and Terms of Service (accessible publicly or authenticated)
    if (activeTab === 'about') {
        return (
            <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <main className="flex-1 w-full max-w-md mx-auto px-4 pt-4 pb-12 relative">
                    <Suspense fallback={<ClaimIdentitySkeleton />}>
                        <AboutPage />
                    </Suspense>
                </main>
                <Toast />
            </div>
        );
    }

    if (activeTab === 'privacy' || activeTab === 'terms') {
        return (
            <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <main className="flex-1 w-full max-w-md mx-auto px-4 pt-4 pb-12 relative">
                    <Suspense fallback={<ClaimIdentitySkeleton />}>
                        <LegalPage initialMode={activeTab === 'terms' ? 'terms' : 'privacy'} />
                    </Suspense>
                </main>
                <Toast />
            </div>
        );
    }

    // Direct /admin visit before auth still renders strict Admin Sign-In Gate
    if (!isAuthenticated && !isAdminConsoleUnlocked && activeTab === 'admin') {
        return (
            <div className="min-h-screen w-full bg-surface-canvas text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <main className="flex-1 w-full max-w-md mx-auto px-4 pt-6 pb-10 relative">
                    <Suspense fallback={<AdminSkeleton />}>
                        <AdminPage />
                    </Suspense>
                </main>
                <Toast />
            </div>
        );
    }

    if (isAuthLoading && !isAuthenticated) {
        return (
            <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <ClaimIdentitySkeleton />
                <Toast />
            </div>
        );
    }

    // Require authentication: if not authenticated on the server DB, throw directly to OnboardingScreen (login/register)
    if (!isAuthenticated && activeTab !== 'admin') {
        return (
            <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <div className="max-w-md mx-auto w-full px-4 pt-3">
                    <InstallPrompt />
                </div>
                <Suspense fallback={<ClaimIdentitySkeleton />}>
                    <OnboardingScreen />
                </Suspense>
                <Toast />
            </div>
        );
    }

    // Show room setup/join screen when authenticated but without any active/selected room and no pending invite
    if (
        isAuthenticated &&
        groups.length === 0 &&
        !isFormerActiveGroup &&
        activeTab !== 'groups' &&
        activeTab !== 'loans' &&
        activeTab !== 'personal' &&
        activeTab !== 'profile' &&
        !pendingInviteCode
    ) {
        return (
            <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
                <PwaUpdatePrompt />
                <div className="max-w-md mx-auto w-full px-4 pt-3">
                    <InstallPrompt />
                </div>
                <Suspense fallback={<ClaimIdentitySkeleton />}>
                    <OnboardingScreen />
                </Suspense>
                <Toast />
            </div>
        );
    }

    return (
        <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col relative font-sans">
            <PwaUpdatePrompt />
            {/* Sticky Header with Trip Brand & Active Person Switcher */}
            <Header />

            {/* Main Content Area */}
            <PullToRefresh onRefresh={handleGlobalRefresh}>
                <main className="flex-1 w-full max-w-md mx-auto px-4 pt-20 pb-24 relative">
                    <InstallPrompt />
                    {isFormerActiveGroup && activeTab !== 'groups' && (
                        <div className="mb-3 p-3 rounded-2xl bg-surface-container-low border border-outline-variant/35 flex items-center justify-between gap-2.5 shadow-2xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                                    <AppIcon name="schedule" className="text-[18px]" />
                                </div>
                                <div className="min-w-0">
                                    <span className="text-xs font-bold text-on-surface block truncate">
                                        Read-Only Historical Archive
                                    </span>
                                    <span className="text-[10px] text-on-surface-variant block truncate">
                                        {activeGroup?.leftReason === 'REMOVED'
                                            ? 'Removed from room'
                                            : 'Left room'}{' '}
                                        {activeGroup?.leftAt
                                            ? `• Snapshot up to ${new Date(
                                                  activeGroup.leftAt
                                              ).toLocaleDateString(undefined, {
                                                  day: 'numeric',
                                                  month: 'short',
                                              })}`
                                            : ''}
                                    </span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveTab('groups')}
                                className="h-8 px-2.5 rounded-xl bg-primary/12 hover:bg-primary/20 text-primary text-[11px] font-bold shrink-0 cursor-pointer"
                            >
                                Rooms
                            </button>
                        </div>
                    )}
                    <AnimatePresence mode="wait" initial={false}>
                        <m.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={PAGE_TRANSITION}
                        >
                            {activeTab === 'dashboard' && <Dashboard />}
                            {activeTab === 'splits' && (
                                <Suspense fallback={<SplitsSkeleton />}>
                                    <SplitsPage />
                                </Suspense>
                            )}
                            {activeTab === 'add' && (
                                <Suspense fallback={<AddPageSkeleton />}>
                                    <AddPage />
                                </Suspense>
                            )}
                            {activeTab === 'analytics' && (
                                <Suspense fallback={<AnalyticsSkeleton />}>
                                    <AnalyticsPage />
                                </Suspense>
                            )}
                            {activeTab === 'personal' && (
                                <Suspense fallback={<AnalyticsSkeleton />}>
                                    <PersonalPage />
                                </Suspense>
                            )}
                            {activeTab === 'admin' && (
                                <Suspense fallback={<AdminSkeleton />}>
                                    <AdminPage />
                                </Suspense>
                            )}
                            {activeTab === 'people' && (
                                <Suspense fallback={<PeopleSkeleton />}>
                                    <PeoplePage />
                                </Suspense>
                            )}
                            {activeTab === 'loans' && (
                                <Suspense fallback={<SplitsSkeleton />}>
                                    <LoansPage />
                                </Suspense>
                            )}
                            {activeTab === 'groups' && (
                                <Suspense fallback={<PeopleSkeleton />}>
                                    <GroupsPage />
                                </Suspense>
                            )}
                            {activeTab === 'profile' && (
                                <Suspense fallback={<PeopleSkeleton />}>
                                    <ProfilePage />
                                </Suspense>
                            )}
                        </m.div>
                    </AnimatePresence>
                </main>
            </PullToRefresh>

            {/* Bottom Tab Navigation Bar */}
            <BottomNav />

            {/* Global Interactive Toast */}
            <Toast />

            {/* Seamless In-App Room Invite Join Dialog */}
            <JoinRoomModal />

            {/* Interactive Onboarding & Per-Section Feature Guides */}
            <AppTour
                run={tourRun}
                sectionId={activeTourSection}
                onFinish={finishTour}
            />
            <TourGuideModal
                isOpen={isTourGuideOpen}
                activeTab={activeTab}
                onClose={closeTourGuide}
                onStartSectionTour={startTour}
                onOpenWhatsNew={openWhatsNewModal}
            />
            <WhatsNewModal
                isOpen={isWhatsNewOpen}
                onDismiss={() => {
                    markReleaseSeen(APP_VERSION);
                    closeWhatsNewModal();
                }}
                onStartWhatsNewTour={() => {
                    markReleaseSeen(APP_VERSION);
                    closeWhatsNewModal();
                    startTour('whats_new');
                }}
            />
        </div>
    );
}

export function App() {
    const [isCacheReady, setIsCacheReady] = useState(false);

    useEffect(() => {
        let mounted = true;
        let settled = false;
        const initialTab =
            typeof window !== 'undefined' ? getTabFromPathname(window.location.pathname) : 'dashboard';

        const finishStartup = () => {
            if (!mounted || settled) return;
            settled = true;
            setIsCacheReady(true);
            // Proactively prefetch people details & member list on startup when a user room is active
            // so UPI IDs and QR collection are ready offline even before visiting People tab
            const activeGroupId = getActiveGroupId();
            if (typeof navigator !== 'undefined' && navigator.onLine && getUserToken() && activeGroupId) {
                queryClient.prefetchQuery({
                    queryKey: queryKeys.peopleDetails(activeGroupId),
                    queryFn: () => apiFetch('/people/details?refresh=false'),
                });
                queryClient.prefetchQuery({
                    queryKey: queryKeys.people(false, activeGroupId),
                    queryFn: () => apiFetch('/people?refresh=false'),
                });
            }
        };

        const timeoutId = window.setTimeout(finishStartup, IDB_STARTUP_TIMEOUT_MS);

        Promise.allSettled([
            setupQueryCachePersistence(queryClient, {
                deferAnalytics: initialTab !== 'analytics',
            }),
            syncPersistentDeviceId(),
        ]).finally(() => {
            window.clearTimeout(timeoutId);
            finishStartup();
        });

        return () => {
            mounted = false;
            window.clearTimeout(timeoutId);
        };
    }, []);

    useEffect(() => {
        if (!isCacheReady) return;

        const prefetchLazyRoutes = () => {
            void import('./pages/splits/index.tsx');
            void import('./pages/add/index.tsx');
            void import('./pages/people/index.tsx');
            void import('./pages/loans/index.tsx');
            void import('./pages/analytics/index.tsx');
            void import('./pages/groups/GroupsPage.tsx');
            void import('./pages/onboarding/OnboardingScreen.tsx');
        };

        const win = window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            cancelIdleCallback?: (handle: number) => void;
        };

        if (typeof win.requestIdleCallback === 'function') {
            const idleId = win.requestIdleCallback(prefetchLazyRoutes, { timeout: 2500 });
            return () => {
                win.cancelIdleCallback?.(idleId);
            };
        }

        const timerId = window.setTimeout(prefetchLazyRoutes, 400);
        return () => {
            window.clearTimeout(timerId);
        };
    }, [isCacheReady]);

    if (!isCacheReady) {
        return <AppBootSplash label="Loading your offline cache..." />;
    }

    return (
        <LazyMotion features={domAnimation} strict>
            <MotionConfig reducedMotion="user">
                <QueryClientProvider client={queryClient}>
                    <ExpenseProvider>
                        <TouchTooltipOverlay />
                        <MobileGate>
                            <MainApp />
                        </MobileGate>
                    </ExpenseProvider>
                </QueryClientProvider>
            </MotionConfig>
        </LazyMotion>
    );
}

export default App;
