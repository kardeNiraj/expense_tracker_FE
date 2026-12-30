import React, { useMemo, useState, useEffect } from 'react';
import { useExpense } from '../../context';
import {
    apiFetch,
    useCategories,
    useCategoryMeta,
    usePeople,
    usePeopleDetails,
    useLoans,
    useFxContext,
    useAddExpenseMutation,
    useAddSplitMutation,
    useCreateLoanMutation,
} from '../../api';
import {
    AmountInputCard,
    AppIcon,
    Avatar,
    CompactDateTimePicker,
    SlidingTabs,
    TravelCurrencyBar,
    VoiceExpenseButton,
    ReceiptSplitterModal,
    type AppliedReceiptSplit,
} from '../../components';
import {
    clearGpsCountryCache,
    computeRateBetween,
    detectGpsCountry,
    detectTimezoneCountryOffline,
    formatAmountInCurrency,
    getCurrencyMeta,
    getLocationConsent,
    loadGpsCountryCache,
    normalizeCurrency,
    setLocationConsent,
    type DetectedCountryLocation,
} from '../../utils/currencyUtils';
import { triggerHaptic } from '../../utils/haptics';
import { toDateTimeLocalInput, fromDateTimeLocalInput } from '../../utils/formatters';
import { detectCategory } from '../../utils/categoryKeywords';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { DEFAULT_CATEGORIES } from '../../config';
import type { ParsedVoiceExpense } from '../../utils/voiceExpenseParser';


export function AddPage() {
    const {
        user,
        isAuthenticated,
        activePerson,
        activeGroup,
        isFormerActiveGroup,
        isRoomArchived,
        isRoomClosed,
        setActiveTab,
        showToast,
        addIntent,
        consumeAddIntent,
    } = useExpense();
    const { isOnline } = useOfflineSync();
    const [mode, setMode] = useState<'expense' | 'split' | 'lend'>('split');
    const [autoStartVoice, setAutoStartVoice] = useState(false);

    const { data: rawCategories = [] } = useCategories();
    const { data: categoryMetaData } = useCategoryMeta(isAuthenticated);
    const categories = rawCategories.length > 0 ? rawCategories : DEFAULT_CATEGORIES;
    const learnedCategoryKeywords = categoryMetaData?.keywords;
    const { data: people = [], refetch: refetchPeople, isFetching: isPeopleFetching } = usePeople();
    const { data: peopleDetails = [] } = usePeopleDetails();
    const { data: loansData } = useLoans(user?.userId, isAuthenticated);

    const userMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const p of peopleDetails) {
            if (p.name && p.userId) {
                map.set(p.name.trim().toLowerCase(), p.userId);
            }
        }
        return map;
    }, [peopleDetails]);

    const resolveUserId = (name?: string | null): string | null => {
        if (!name) return null;
        const lower = name.trim().toLowerCase();
        if (
            user?.userId &&
            ((user.name && user.name.trim().toLowerCase() === lower) ||
                (activePerson && activePerson.trim().toLowerCase() === lower))
        ) {
            return user.userId;
        }
        return userMap.get(lower) || null;
    };

    // Quick Expense Form States
    const [expensePayee, setExpensePayee] = useState(activePerson);
    const [expenseCategory, setExpenseCategory] = useState('');
    const [isExpenseCategoryManual, setIsExpenseCategoryManual] = useState(false);
    const [expenseAmount, setExpenseAmount] = useState('');
    const [expenseDesc, setExpenseDesc] = useState('');
    const [expenseDateTime, setExpenseDateTime] = useState(() => toDateTimeLocalInput(new Date()));

    // Group Split Form States
    const [splitAmount, setSplitAmount] = useState('');
    const [splitDesc, setSplitDesc] = useState('');
    const [splitCategory, setSplitCategory] = useState('');
    const [isSplitCategoryManual, setIsSplitCategoryManual] = useState(false);
    const [splitPaidBy, setSplitPaidBy] = useState(activePerson);
    const [splitDateTime, setSplitDateTime] = useState(() => toDateTimeLocalInput(new Date()));
    const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
    const [recordExpense, setRecordExpense] = useState(true);

    // Optional Contribution
    const [hasContribution, setHasContribution] = useState(false);
    const [contributionPerson, setContributionPerson] = useState('');
    const [contributionAmt, setContributionAmt] = useState('');

    // Step 4: Split Distribution Mode (Equal vs Shares/Weights)
    const [splitDistributionMode, setSplitDistributionMode] = useState<'EQUAL' | 'SHARES'>('EQUAL');
    const [shares, setShares] = useState<Record<string, number>>({});
    const [receiptCustomShares, setReceiptCustomShares] = useState<Record<string, number> | null>(null);
    const [showReceiptSplitter, setShowReceiptSplitter] = useState(false);

    // Travel / Multi-Currency State
    const nativeCurrency = normalizeCurrency(user?.nativeCurrency, 'INR');
    const fxContextQuery = useFxContext(nativeCurrency, isAuthenticated);
    const [manualCurrency, setManualCurrency] = useState<string | null>(null);
    const [manualExchangeRate, setManualExchangeRate] = useState<number | null>(null);
    const [gpsLocation, setGpsLocation] = useState<DetectedCountryLocation | null>(() =>
        loadGpsCountryCache()
    );
    const [isDetectingGps, setIsDetectingGps] = useState(false);
    const [isRefreshingIp, setIsRefreshingIp] = useState(false);
    const [locationConsent, setLocationConsentState] = useState<'granted' | 'denied' | 'unset'>(() =>
        getLocationConsent()
    );

    const detectedLocation: DetectedCountryLocation | null =
        gpsLocation ||
        fxContextQuery.data?.detected ||
        detectTimezoneCountryOffline();

    const activeCurrency = normalizeCurrency(
        manualCurrency || detectedLocation?.currency || nativeCurrency,
        nativeCurrency
    );
    const isForeignCurrency = activeCurrency !== nativeCurrency;
    const fxRate = useMemo(() => {
        if (!isForeignCurrency) return 1;
        if (manualExchangeRate && manualExchangeRate > 0) return manualExchangeRate;
        const computed = computeRateBetween(
            activeCurrency,
            nativeCurrency,
            fxContextQuery.data?.rates,
            fxContextQuery.data?.nativeCurrency || nativeCurrency
        );
        return computed || 1;
    }, [
        activeCurrency,
        fxContextQuery.data?.nativeCurrency,
        fxContextQuery.data?.rates,
        isForeignCurrency,
        manualExchangeRate,
        nativeCurrency,
    ]);

    const runGpsDetection = async (silent = false) => {
        if (isDetectingGps) return;
        setIsDetectingGps(true);
        try {
            const loc = await detectGpsCountry();
            if (loc?.currency) {
                setGpsLocation(loc);
                setManualCurrency(null);
                setManualExchangeRate(null);
                if (!silent) {
                    showToast(`Detected ${loc.countryName} (${loc.currency})`, 'my_location');
                }
            } else if (!silent) {
                showToast('Could not detect country via GPS; using IP/timezone fallback.', 'info');
            }
        } catch {
            if (!silent) {
                showToast('GPS unavailable; using fallback country currency.', 'info');
            }
        } finally {
            setIsDetectingGps(false);
        }
    };

    const handleAllowGpsConsent = () => {
        setLocationConsent('granted');
        setLocationConsentState('granted');
        void runGpsDetection(false);
    };

    useEffect(() => {
        if (locationConsent !== 'granted' || gpsLocation || manualCurrency) return;
        let cancelled = false;
        void detectGpsCountry()
            .then((loc) => {
                if (cancelled || !loc?.currency) return;
                setGpsLocation(loc);
                setManualExchangeRate(null);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [gpsLocation, locationConsent, manualCurrency]);

    const buildCurrencyPayload = (loggedAmt: number) => {
        const cleanOrig = Math.round((Number(loggedAmt) || 0) * 100) / 100;
        const rate = isForeignCurrency ? fxRate : 1;
        const nativeAmt = isForeignCurrency
            ? Math.round(cleanOrig * rate * 100) / 100
            : cleanOrig;
        return {
            amount: nativeAmt,
            originalAmount: cleanOrig,
            currency: activeCurrency,
            nativeCurrency,
            exchangeRate: rate,
            rateSource: manualExchangeRate
                ? 'CUSTOM'
                : fxContextQuery.data?.source || 'CLIENT',
            rateTimestamp: fxContextQuery.data?.fetchedAt || new Date().toISOString(),
            countryCode: detectedLocation?.countryCode || null,
        };
    };

    // Lent / Borrowed (IOU) Form States
    const [loanDirection, setLoanDirection] = useState<'LENT' | 'BORROWED'>('LENT');
    const [loanCounterparty, setLoanCounterparty] = useState('');
    const [loanAmount, setLoanAmount] = useState('');
    const [loanNote, setLoanNote] = useState('');
    const [loanDueDate, setLoanDueDate] = useState('');
    const [loanUpiId, setLoanUpiId] = useState('');

    useEffect(() => {
        if (!addIntent) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            if (addIntent === 'group') {
                setMode('split');
            } else if (addIntent === 'single') {
                setMode('expense');
            } else if (addIntent === 'lend') {
                setMode('lend');
            } else if (addIntent === 'voice') {
                setAutoStartVoice(true);
            } else if (addIntent === 'scan') {
                if (isOnline) {
                    setShowReceiptSplitter(true);
                } else {
                    showToast('Receipt photo OCR requires an internet connection', 'cloud_off');
                }
            }
            consumeAddIntent();
        });
        return () => {
            cancelled = true;
        };
    }, [addIntent, consumeAddIntent, isOnline, showToast]);

    const addExpenseMutation = useAddExpenseMutation();
    const addSplitMutation = useAddSplitMutation();
    const createLoanMutation = useCreateLoanMutation();

    const loanSuggestions = useMemo(() => {
        const set = new Set<string>();
        loansData?.summary?.byPerson?.forEach((p) => {
            if (p.counterparty) set.add(p.counterparty);
        });
        loansData?.loans?.forEach((l) => {
            if (l.counterparty) set.add(l.counterparty);
        });
        people.forEach((p) => {
            if (p && p.toLowerCase() !== activePerson.toLowerCase()) {
                set.add(p);
            }
        });
        return Array.from(set).slice(0, 10);
    }, [loansData, people, activePerson]);

    // Derived defaults when not explicitly selected (or when active room changes)
    const defaultCategory =
        categories.find((c) => c.toLowerCase() === 'food & dining') ||
        categories[0] ||
        'Food & Dining';
    const activeExpenseCategory = expenseCategory || defaultCategory;
    const activeSplitCategory = splitCategory || defaultCategory;
    const activeExpensePayee =
        people.length === 0 || people.includes(expensePayee)
            ? expensePayee || activePerson
            : people.includes(activePerson)
              ? activePerson
              : people[0] || activePerson;
    const activeSplitPaidBy =
        people.length === 0 || people.includes(splitPaidBy)
            ? splitPaidBy || activePerson
            : people.includes(activePerson)
              ? activePerson
              : people[0] || activePerson;
    const validSelectedParticipants = selectedParticipants.filter((p) => people.includes(p));
    const activeParticipants =
        validSelectedParticipants.length > 0 ? validSelectedParticipants : people;
    const activeContributionPerson =
        contributionPerson && people.includes(contributionPerson)
            ? contributionPerson
            : people[0] || '';

    const adjustShare = (person: string, delta: number) => {
        triggerHaptic('light');
        setReceiptCustomShares(null);
        setShares((prev) => {
            const current = prev[person] !== undefined ? prev[person] : 1;
            const next = Math.max(0, Math.min(10, current + delta));
            return { ...prev, [person]: next };
        });
    };

    // Calculate shares and penny-perfect distribution (supports custom receipt allocation)
    const splitAmountNum = parseFloat(splitAmount) || 0;
    const totalShares = useMemo(
        () =>
            activeParticipants.reduce(
                (sum, p) => sum + (shares[p] !== undefined ? shares[p] : 1),
                0
            ),
        [activeParticipants, shares]
    );

    const computedShares: Record<string, number> = useMemo(() => {
        if (receiptCustomShares) {
            return receiptCustomShares;
        }

        const res: Record<string, number> = {};
        if (totalShares > 0 && splitAmountNum > 0) {
            let distributedSum = 0;
            const participating = activeParticipants.filter(
                (p) => (shares[p] !== undefined ? shares[p] : 1) > 0
            );
            participating.forEach((p, idx) => {
                const weight = shares[p] !== undefined ? shares[p] : 1;
                if (idx === participating.length - 1) {
                    res[p] = Math.max(0, Math.round((splitAmountNum - distributedSum) * 100) / 100);
                } else {
                    const shareAmt = Math.round(((weight / totalShares) * splitAmountNum) * 100) / 100;
                    res[p] = shareAmt;
                    distributedSum += shareAmt;
                }
            });
        }
        return res;
    }, [receiptCustomShares, splitAmountNum, totalShares, activeParticipants, shares]);


    const handleSplitDescChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newDesc = e.target.value;
        setSplitDesc(newDesc);
        if (!isSplitCategoryManual) {
            const detected = detectCategory(newDesc, categories, learnedCategoryKeywords);
            if (detected && detected !== splitCategory) {
                setSplitCategory(detected);
            }
        }
    };

    const handleExpenseDescChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newDesc = e.target.value;
        setExpenseDesc(newDesc);
        if (!isExpenseCategoryManual) {
            const detected = detectCategory(newDesc, categories, learnedCategoryKeywords);
            if (detected && detected !== expenseCategory) {
                setExpenseCategory(detected);
            }
        }
    };

    const handleQuickExpenseSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amt = parseFloat(expenseAmount);
        if (!amt || !expenseDesc || !activeExpenseCategory) {
            triggerHaptic('warning');
            return;
        }

        try {
            const fxPayload = buildCurrencyPayload(amt);
            const res = await addExpenseMutation.mutateAsync({
                payee: activeExpensePayee,
                userId: resolveUserId(activeExpensePayee),
                category: activeExpenseCategory,
                ...fxPayload,
                description: expenseDesc,
                timestamp: fromDateTimeLocalInput(expenseDateTime),
            });
            triggerHaptic('success');
            const loggedDisplay = formatAmountInCurrency(amt, activeCurrency);
            if ((res as { offline?: boolean })?.offline || !navigator.onLine) {
                showToast(`Saved ${loggedDisplay} offline! Will sync automatically when connected.`, 'cloud_off');
            } else {
                showToast(`Recorded expense of ${loggedDisplay} for ${expenseDesc}!`);
            }
            setExpenseAmount('');
            setExpenseDesc('');
            setExpenseDateTime(toDateTimeLocalInput(new Date()));
            setIsExpenseCategoryManual(false);
            setActiveTab('dashboard');
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Error adding expense: ${String(err)}`, 'error');
        }
    };

    const handleGroupSplitSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amt = parseFloat(splitAmount);
        if (!amt || !splitDesc || !activeSplitCategory || activeParticipants.length === 0) {
            triggerHaptic('warning');
            return;
        }

        const isSharesMode = splitDistributionMode === 'SHARES';
        const participatingPeople = isSharesMode
            ? activeParticipants.filter((p) => (shares[p] !== undefined ? shares[p] : 1) > 0)
            : activeParticipants;

        if (participatingPeople.length === 0) {
            triggerHaptic('warning');
            showToast('Please select at least one participant with a share > 0', 'warning');
            return;
        }

        const fxPayload = buildCurrencyPayload(amt);
        const rawCustomShares = isSharesMode
            ? participatingPeople.map((p) => ({ person: p, share: computedShares[p] || 0 }))
            : undefined;

        const customShares =
            rawCustomShares && rawCustomShares.length > 0
                ? isForeignCurrency
                    ? (() => {
                          let convertedSum = 0;
                          return rawCustomShares.map((cs, idx) => {
                              if (idx === rawCustomShares.length - 1) {
                                  return {
                                      ...cs,
                                      share: Math.max(
                                          0.01,
                                          Math.round((fxPayload.amount - convertedSum) * 100) / 100
                                      ),
                                  };
                              }
                              const conv = Math.round(cs.share * fxPayload.exchangeRate * 100) / 100;
                              convertedSum += conv;
                              return { ...cs, share: conv };
                          });
                      })()
                    : rawCustomShares
                : undefined;

        const contributions =
            hasContribution && contributionAmt && activeContributionPerson
                ? [
                      {
                          person: activeContributionPerson,
                          userId: resolveUserId(activeContributionPerson),
                          amount: isForeignCurrency
                              ? Math.round(parseFloat(contributionAmt) * fxPayload.exchangeRate * 100) / 100
                              : parseFloat(contributionAmt),
                      },
                  ]
                : [];

        const paidByUserId = resolveUserId(activeSplitPaidBy);
        const createdByUserId = resolveUserId(activePerson) || user?.userId || null;

        const enrichedCustomShares = customShares
            ? customShares.map((cs) => ({
                  ...cs,
                  userId: resolveUserId(cs.person),
              }))
            : undefined;

        try {
            await addSplitMutation.mutateAsync({
                ...fxPayload,
                description: splitDesc,
                category: activeSplitCategory,
                paidBy: activeSplitPaidBy,
                paidByUserId,
                createdBy: activePerson,
                createdByUserId,
                timestamp: fromDateTimeLocalInput(splitDateTime),
                participants: participatingPeople,
                contributions,
                recordExpense,
                splitMode: isSharesMode ? 'CUSTOM' : 'EQUAL',
                customShares: enrichedCustomShares,
            });
            triggerHaptic('success');
            const loggedDisplay = formatAmountInCurrency(amt, activeCurrency);
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                showToast(`Split (${loggedDisplay}) saved offline! Will sync automatically when connected.`, 'cloud_off');
            } else {
                showToast(`Created split for ${splitDesc} (${loggedDisplay})!`);
            }
            setSplitAmount('');
            setSplitDesc('');
            setSplitDateTime(toDateTimeLocalInput(new Date()));
            setHasContribution(false);
            setContributionAmt('');
            setIsSplitCategoryManual(false);
            setActiveTab('splits');
        } catch (err: unknown) {
            triggerHaptic('warning');
            showToast(`Error creating split: ${String(err)}`, 'error');
        }
    };

    const toggleParticipant = (person: string) => {
        triggerHaptic('light');
        setReceiptCustomShares(null);
        const currentList = selectedParticipants.length > 0 ? selectedParticipants : people;
        if (currentList.includes(person)) {
            if (currentList.length > 1) {
                setSelectedParticipants(currentList.filter((p) => p !== person));
            }
        } else {
            setSelectedParticipants([...currentList, person]);
        }
    };

    const selectAllParticipants = () => {
        triggerHaptic('light');
        setReceiptCustomShares(null);
        setSelectedParticipants(people);
    };

    const handleModeSwitch = (newMode: 'expense' | 'split' | 'lend') => {
        triggerHaptic('medium');
        setMode(newMode);
    };

    const handleLoanSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isOnline) {
            showToast('Recording lent money requires an internet connection', 'cloud_off');
            return;
        }
        const amt = parseFloat(loanAmount);
        if (isNaN(amt) || amt <= 0) {
            showToast(
                `Enter a valid amount greater than ${formatAmountInCurrency(0, activeCurrency)}`,
                'warning'
            );
            return;
        }
        if (!loanCounterparty.trim() || loanCounterparty.trim().length < 2) {
            showToast('Enter the person name (at least 2 characters)', 'warning');
            return;
        }

        triggerHaptic('medium');
        try {
            const fxPayload = buildCurrencyPayload(amt);
            await createLoanMutation.mutateAsync({
                direction: loanDirection,
                counterparty: loanCounterparty.trim(),
                ...fxPayload,
                note: loanNote.trim(),
                dueDate: loanDueDate.trim() || null,
                upiId: loanUpiId.trim() || null,
            });
            triggerHaptic('success');
            const loggedDisplay = formatAmountInCurrency(amt, activeCurrency);
            showToast(
                loanDirection === 'BORROWED'
                    ? `Recorded ${loggedDisplay} borrowed from ${loanCounterparty.trim()}`
                    : `Recorded ${loggedDisplay} lent to ${loanCounterparty.trim()}`,
                'check_circle'
            );
            setLoanAmount('');
            setLoanCounterparty('');
            setLoanNote('');
            setLoanDueDate('');
            setLoanUpiId('');
            setActiveTab('loans');
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to save loan entry', 'error');
        }
    };

    const handleVoiceParsed = (parsed: ParsedVoiceExpense) => {
        if (parsed.isLend) {
            setMode('lend');
            setLoanDirection(parsed.lendDirection === 'BORROWED' ? 'BORROWED' : 'LENT');
            if (parsed.amount) {
                setLoanAmount(String(parsed.amount));
            }
            if (parsed.counterparty) {
                setLoanCounterparty(parsed.counterparty);
            }
            if (parsed.description) {
                setLoanNote(parsed.description);
            }
        } else if (parsed.isSplit) {
            setMode('split');
            if (parsed.amount) {
                setSplitAmount(String(parsed.amount));
            }
            if (parsed.description) {
                setSplitDesc(parsed.description);
            }
            if (parsed.category) {
                setSplitCategory(parsed.category);
                setIsSplitCategoryManual(true);
            }
            if (parsed.participants && parsed.participants.length > 0) {
                const combined = Array.from(new Set([activePerson, ...parsed.participants]));
                setSelectedParticipants(combined);
            }
        } else {
            setMode('expense');
            if (parsed.amount) {
                setExpenseAmount(String(parsed.amount));
            }
            if (parsed.description) {
                setExpenseDesc(parsed.description);
            }
            if (parsed.category) {
                setExpenseCategory(parsed.category);
                setIsExpenseCategoryManual(true);
            }
        }
    };

    const handleApplyReceiptSplit = (data: AppliedReceiptSplit) => {
        setMode('split');
        setSplitAmount(String(data.totalAmount));
        setSplitDesc(data.description);
        const detected =
            detectCategory(data.description, categories, learnedCategoryKeywords) || 'Food & Dining';
        setSplitCategory(detected);
        setIsSplitCategoryManual(true);
        setSelectedParticipants(data.participants);
        setSplitDistributionMode('SHARES');
        setReceiptCustomShares(data.customShares);
    };

    if (isFormerActiveGroup || isRoomArchived || isRoomClosed) {
        const title = isFormerActiveGroup
            ? 'Former Membership (Read-Only)'
            : isRoomClosed
              ? 'Room is Closed (Read-Only)'
              : 'Room is Archived';

        const description = isFormerActiveGroup
            ? `You are viewing historical records for ${activeGroup?.name || 'this room'}. New expenses cannot be added.`
            : isRoomClosed
              ? `"${activeGroup?.name || 'This room'}" has been permanently closed. All debts are settled and records are frozen.`
              : `"${activeGroup?.name || 'This room'}" is currently archived. New expenses are disabled, but you can still settle remaining debts under Splits.`;

        const icon = isRoomArchived ? 'inventory_2' : 'lock';

        return (
            <div className="flex flex-col w-full pb-12 space-y-4 pt-2">
                <div className="p-5 rounded-3xl bg-surface-container-lowest border border-outline-variant/30 text-center space-y-3 shadow-xs">
                    <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                            isRoomArchived
                                ? 'bg-tertiary/15 text-tertiary'
                                : 'bg-surface-container-high text-on-surface-variant'
                        }`}
                    >
                        <AppIcon name={icon} className="text-[24px]" />
                    </div>
                    <div className="space-y-1">
                        <h2 className="text-base font-bold text-on-surface font-headline">
                            {title}
                        </h2>
                        <p className="text-xs text-on-surface-variant max-w-xs mx-auto leading-relaxed">
                            {description}
                        </p>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => setActiveTab('splits')}
                            className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                        >
                            View Splits
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('groups')}
                            className="h-10 px-4 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface cursor-pointer"
                        >
                            Room Settings
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col w-full pb-12 space-y-4">
            {/* Header */}
            <div className="pt-1 flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold text-on-surface tracking-tight font-headline">
                        Add New Record
                    </h1>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                        Record an expense or split mapped to this room
                    </p>
                </div>
                {activeGroup && (
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setActiveTab('groups');
                        }}
                        className="mt-0.5 h-7 px-2.5 rounded-full bg-primary/10 hover:bg-primary/15 border border-primary/25 text-primary text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 max-w-[140px]"
                        title={`Mapped to ${activeGroup.name} • Tap to switch room`}
                    >
                        <AppIcon name={activeGroup.icon || 'groups'} className="text-[13px] shrink-0" />
                        <span className="truncate">{activeGroup.name}</span>
                    </button>
                )}
            </div>

            {/* Mode Switcher Toggle */}
            <div data-tour="add-mode-tabs">
                <SlidingTabs
                    ariaLabel="Expense logging mode"
                    size="lg"
                    haptic={false}
                    value={mode}
                    onChange={(next) => handleModeSwitch(next)}
                    options={[
                        { id: 'split', label: 'Group Split', icon: 'call_split' },
                        { id: 'expense', label: 'Single', icon: 'receipt' },
                        { id: 'lend', label: 'Lent / IOU', icon: 'handshake' },
                    ]}
                />
            </div>

            {/* Smart Fast Input: Voice Logging & Camera Receipt Splitter */}
            <div data-tour="add-smart-fill" className="flex items-center justify-between flex-wrap gap-2 px-1 py-0.5">
                <span className="text-xs font-medium text-on-surface-variant">
                    Smart fill
                </span>
                <div className="flex items-center flex-wrap gap-1.5">
                    <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => {
                            triggerHaptic('light');
                            setShowReceiptSplitter(true);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition-colors shadow-xs ${
                            !isOnline
                                ? 'bg-surface-container text-on-surface-variant border-outline-variant/30 opacity-50 cursor-not-allowed'
                                : 'bg-secondary/10 hover:bg-secondary/15 text-secondary border-secondary/20 cursor-pointer active:scale-95'
                        }`}
                        title={
                            isOnline
                                ? 'Scan check / receipt to claim individual dishes'
                                : 'Receipt OCR requires internet connection'
                        }
                    >
                        <AppIcon name={isOnline ? 'receipt_long' : 'cloud_off'} className="text-[16px]" />
                        <span>{isOnline ? 'Scan Receipt' : 'Scan (Offline)'}</span>
                    </button>
                    <VoiceExpenseButton
                        people={people}
                        detectCategory={(desc) => detectCategory(desc, categories, learnedCategoryKeywords)}
                        onExpenseParsed={handleVoiceParsed}
                        onToast={showToast}
                        currencyCode={activeCurrency}
                        autoStart={autoStartVoice}
                        onAutoStartConsumed={() => setAutoStartVoice(false)}
                    />
                </div>
            </div>

            {/* Auto-Detected Country & Currency Bar */}
            <div data-tour="add-currency-bar">
            <TravelCurrencyBar
                selectedCurrency={activeCurrency}
                nativeCurrency={nativeCurrency}
                exchangeRate={fxRate}
                amountLogged={
                    mode === 'split'
                        ? splitAmountNum
                        : mode === 'expense'
                          ? parseFloat(expenseAmount) || 0
                          : parseFloat(loanAmount) || 0
                }
                detectedLocation={detectedLocation}
                isDetectingGps={isDetectingGps}
                isRefreshingIp={isRefreshingIp || fxContextQuery.isRefetching}
                needsLocationConsent={locationConsent === 'unset'}
                onAllowGpsConsent={handleAllowGpsConsent}
                onDetectGps={() => void runGpsDetection(false)}
                onRefreshIp={async () => {
                    if (isRefreshingIp) return;
                    setIsRefreshingIp(true);
                    setGpsLocation(null);
                    clearGpsCountryCache();
                    setManualCurrency(null);
                    setManualExchangeRate(null);
                    try {
                        const refreshed = await fxContextQuery.refetch();
                        const nextLoc = refreshed.data?.detected;
                        if (nextLoc?.currency) {
                            showToast(
                                `Detected ${nextLoc.countryName} (${nextLoc.currency}) via ${nextLoc.detectionMethod}`,
                                'public'
                            );
                        } else {
                            showToast('Could not detect country via IP.', 'info');
                        }
                    } finally {
                        setIsRefreshingIp(false);
                    }
                }}
                onChangeCurrency={(code) => {
                    setManualCurrency(code);
                    setManualExchangeRate(null);
                }}
                onChangeExchangeRate={(rate) => setManualExchangeRate(rate)}
            />
            </div>

            {/* MODE 1: Group Split Form */}
            {mode === 'split' && (
                <form onSubmit={handleGroupSplitSubmit} className="space-y-4">
                    {/* Amount Input */}
                    <div data-tour="add-amount">
                        <AmountInputCard
                            label="Total Bill Amount"
                            currencyCode={activeCurrency}
                            value={splitAmount}
                            onChangeValue={(val) => {
                                setReceiptCustomShares(null);
                                setSplitAmount(val);
                            }}
                            onBeforeQuickAction={() => setReceiptCustomShares(null)}
                        />
                    </div>

                    {/* Description with Smart Auto-detection */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-on-surface-variant block">
                                Description
                            </label>
                            {detectCategory(splitDesc, categories, learnedCategoryKeywords) && !isSplitCategoryManual && (
                                <span className="text-[10px] text-primary font-semibold flex items-center gap-0.5 animate-in fade-in">
                                    <AppIcon name="auto_awesome" className="text-[13px]" />
                                    <span>Category: {activeSplitCategory}</span>
                                </span>
                            )}
                        </div>
                        <input
                            type="text"
                            value={splitDesc}
                            onChange={handleSplitDescChange}
                            placeholder="e.g. Lunch at Dhaba, Paragliding, Local Cab"
                            className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm text-on-surface focus:outline-none border border-outline-variant/20"
                            required
                        />
                    </div>

                    {/* Category Selector */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2">
                        <label className="text-xs font-semibold text-on-surface-variant block">
                            Category
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {categories.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsSplitCategoryManual(true);
                                        setSplitCategory(cat);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                                        activeSplitCategory === cat
                                            ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                            : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-container'
                                    }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Paid By */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2">
                        <label className="text-xs font-semibold text-on-surface-variant block">
                            Paid By
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {people.length === 0 && isPeopleFetching ? (
                                <>
                                    <span className="h-8 w-20 rounded-full bg-outline-variant/25 animate-pulse" />
                                    <span className="h-8 w-24 rounded-full bg-outline-variant/25 animate-pulse" />
                                    <span className="h-8 w-16 rounded-full bg-outline-variant/25 animate-pulse" />
                                </>
                            ) : (
                                people.map((person) => (
                                    <button
                                        key={person}
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setSplitPaidBy(person);
                                        }}
                                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border ${
                                            activeSplitPaidBy === person
                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                : 'bg-surface-container-low text-on-surface border-outline-variant/20 hover:bg-surface-container'
                                        }`}
                                    >
                                        {person === activePerson ? `${person} (You)` : person}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Date & Time of Payment */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30">
                        <CompactDateTimePicker
                            value={splitDateTime}
                            onChange={setSplitDateTime}
                        />
                    </div>

                    {/* Participants & Split Distribution Mode */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-on-surface truncate min-w-0">
                                Split between ({activeParticipants.length} people)
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={async () => {
                                        try {
                                            await apiFetch('/people?refresh=true');
                                            await refetchPeople();
                                            showToast('Refreshed member list!', 'sync');
                                        } catch {
                                            showToast('Failed to refresh members', 'error');
                                        }
                                    }}
                                    disabled={isPeopleFetching}
                                    className="h-7 w-7 sm:w-auto sm:px-2 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1 text-[11px] font-semibold border border-outline-variant/20 shadow-2xs whitespace-nowrap shrink-0"
                                    title="Reload members from server"
                                    aria-label="Reload members"
                                >
                                    <AppIcon
                                        name="sync"
                                        className={`text-[15px] ${isPeopleFetching ? 'animate-spin text-primary' : ''}`}
                                    />
                                    <span className="hidden sm:inline">Reload</span>
                                </button>
                                {splitDistributionMode === 'EQUAL' && (
                                    <button
                                        type="button"
                                        onClick={selectAllParticipants}
                                        className="h-7 px-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary hover:text-primary-container text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border border-outline-variant/20 shadow-2xs active:scale-95"
                                        title="Select all members"
                                        aria-label="Select all members"
                                    >
                                        <AppIcon name="select_all" className="text-[15px]" />
                                        <span>Select All</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Split Mode Segmented Switcher */}
                        <SlidingTabs
                            ariaLabel="Split distribution mode"
                            size="sm"
                            haptic="light"
                            value={splitDistributionMode}
                            onChange={(next) => {
                                if (next === 'EQUAL') {
                                    setReceiptCustomShares(null);
                                }
                                setSplitDistributionMode(next);
                            }}
                            options={[
                                { id: 'EQUAL', label: 'Equal Split', icon: 'equal', tone: 'neutral' },
                                { id: 'SHARES', label: 'Shares / Weights', icon: 'pie_chart', tone: 'primary' },
                            ]}
                        />

                        {splitDistributionMode === 'EQUAL' ? (
                            /* Equal Split: 2-column checklist */
                            <div className="grid grid-cols-2 gap-2">
                                {people.length === 0 && isPeopleFetching ? (
                                    <>
                                        <div className="h-10 rounded-xl bg-outline-variant/20 animate-pulse" />
                                        <div className="h-10 rounded-xl bg-outline-variant/20 animate-pulse" />
                                        <div className="h-10 rounded-xl bg-outline-variant/20 animate-pulse" />
                                        <div className="h-10 rounded-xl bg-outline-variant/20 animate-pulse" />
                                    </>
                                ) : (
                                    people.map((person) => {
                                        const isChecked = activeParticipants.includes(person);
                                        return (
                                            <button
                                                key={person}
                                                type="button"
                                                onClick={() => toggleParticipant(person)}
                                                className={`p-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer border ${
                                                    isChecked
                                                        ? 'bg-primary-fixed/30 border-primary/40 text-on-surface'
                                                        : 'bg-surface-container-low border-outline-variant/20 text-on-surface-variant'
                                                }`}
                                            >
                                                <span>{person}</span>
                                                {isChecked && (
                                                    <AppIcon name="check" className="text-primary text-[18px]" />
                                                )}
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        ) : (
                            /* Shares / Weights: Stepper for couples, kids, unequal */
                            <div className="space-y-2">
                                {splitAmountNum > 0 && totalShares > 0 && (
                                    <div className="px-3 py-2 rounded-xl bg-secondary-fixed/20 border border-secondary/20 flex items-center justify-between text-xs text-on-secondary-fixed font-medium">
                                        <span>Total: {totalShares} shares</span>
                                        <span className="font-mono font-bold">
                                            {formatAmountInCurrency(splitAmountNum / totalShares, activeCurrency)} / share
                                        </span>
                                    </div>
                                )}

                                {people.map((person) => {
                                    const weight = shares[person] !== undefined ? shares[person] : 1;
                                    const isExcluded = weight === 0;
                                    const amountForPerson = computedShares[person] || 0;

                                    return (
                                        <div
                                            key={person}
                                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                                isExcluded
                                                    ? 'bg-surface-container-low/50 border-outline-variant/20 opacity-60'
                                                    : 'bg-surface-container-low border-outline-variant/30'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <Avatar name={person} size="sm" />
                                                <div className="min-w-0">
                                                    <span className="font-semibold text-xs text-on-surface block truncate">
                                                        {person}
                                                    </span>
                                                    <span className="text-[11px] text-on-surface-variant font-mono">
                                                        {isExcluded ? '0 shares (Excluded)' : formatAmountInCurrency(amountForPerson, activeCurrency)}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Stepper [-] [ 1x ] [+] */}
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={weight <= 0}
                                                    onClick={() => adjustShare(person, -1)}
                                                    aria-label={`Decrease share for ${person}`}
                                                    className="w-8 h-8 rounded-lg bg-surface-container-highest text-on-surface hover:bg-surface-container flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer"
                                                >
                                                    <AppIcon name="remove" className="text-[16px]" />
                                                </button>
                                                <span className="w-8 text-center font-mono font-bold text-xs text-on-surface">
                                                    {weight}x
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={weight >= 10}
                                                    onClick={() => adjustShare(person, 1)}
                                                    aria-label={`Increase share for ${person}`}
                                                    className="w-8 h-8 rounded-lg bg-primary-fixed text-on-primary-fixed hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer"
                                                >
                                                    <AppIcon name="add" className="text-[16px]" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Optional Advance Contribution */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-on-surface flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={hasContribution}
                                    onChange={(e) => setHasContribution(e.target.checked)}
                                    className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                                />
                                <span>Record an advance partial contribution</span>
                            </label>
                        </div>

                        {hasContribution && (
                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline-variant/20">
                                <select
                                    value={activeContributionPerson}
                                    onChange={(e) => setContributionPerson(e.target.value)}
                                    className="h-10 px-2 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface border border-outline-variant/20"
                                >
                                    {people.map((p) => (
                                        <option key={p} value={p}>
                                            {p}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="number"
                                    min="1"
                                    value={contributionAmt}
                                    onChange={(e) => setContributionAmt(e.target.value)}
                                    placeholder={`Amount (${getCurrencyMeta(activeCurrency).symbol})`}
                                    className="h-10 px-3 rounded-xl bg-surface-container-low text-xs font-mono font-bold text-on-surface border border-outline-variant/20"
                                />
                            </div>
                        )}
                    </div>

                    {/* Record Expense in room log checkbox */}
                    <div className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between border border-outline-variant/20">
                        <span className="text-xs text-on-surface font-semibold">
                            Record in {activeGroup?.name || 'room'} expense log
                        </span>
                        <input
                            type="checkbox"
                            checked={recordExpense}
                            onChange={(e) => setRecordExpense(e.target.checked)}
                            className="w-5 h-5 rounded text-primary accent-primary cursor-pointer"
                        />
                    </div>

                    {/* Submit Button */}
                    <button
                        type="submit"
                        disabled={addSplitMutation.isPending}
                        className="w-full h-12 rounded-xl bg-primary text-on-primary font-semibold text-sm shadow-xs hover:bg-primary-container active:scale-[0.99] transition-[transform,colors] flex items-center justify-center gap-2 cursor-pointer"
                    >
                        <AppIcon name="call_split" className="text-[20px]" />
                        <span>
                            {addSplitMutation.isPending ? 'Splitting bill...' : 'Create Group Split'}
                        </span>
                    </button>
                </form>
            )}

            {/* MODE 2: Quick Expense Form */}
            {mode === 'expense' && (
                <form onSubmit={handleQuickExpenseSubmit} className="space-y-4">
                    {/* Amount Input */}
                    <AmountInputCard
                        label="Expense Amount"
                        currencyCode={activeCurrency}
                        value={expenseAmount}
                        onChangeValue={setExpenseAmount}
                    />

                    {/* Description with Smart Auto-detection */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-on-surface-variant block">
                                What was this for?
                            </label>
                            {detectCategory(expenseDesc, categories, learnedCategoryKeywords) && !isExpenseCategoryManual && (
                                <span className="text-[10px] text-primary font-semibold flex items-center gap-0.5 animate-in fade-in">
                                    <AppIcon name="auto_awesome" className="text-[13px]" />
                                    <span>Category: {activeExpenseCategory}</span>
                                </span>
                            )}
                        </div>
                        <input
                            type="text"
                            value={expenseDesc}
                            onChange={handleExpenseDescChange}
                            placeholder="e.g. Water Bottles, Tea & Chips, Petrol"
                            className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm text-on-surface focus:outline-none border border-outline-variant/20"
                            required
                        />
                    </div>

                    {/* Category Selector */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2">
                        <label className="text-xs font-semibold text-on-surface-variant block">
                            Category
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {categories.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsExpenseCategoryManual(true);
                                        setExpenseCategory(cat);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                                        activeExpenseCategory === cat
                                            ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                            : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-container'
                                    }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Payee / Spender */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2">
                        <label className="text-xs font-semibold text-on-surface-variant block">
                            Paid By
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {people.length === 0 && isPeopleFetching ? (
                                <>
                                    <span className="h-8 w-20 rounded-full bg-outline-variant/25 animate-pulse" />
                                    <span className="h-8 w-24 rounded-full bg-outline-variant/25 animate-pulse" />
                                    <span className="h-8 w-16 rounded-full bg-outline-variant/25 animate-pulse" />
                                </>
                            ) : (
                                people.map((person) => (
                                    <button
                                        key={person}
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setExpensePayee(person);
                                        }}
                                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border ${
                                            activeExpensePayee === person
                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                : 'bg-surface-container-low text-on-surface border-outline-variant/20 hover:bg-surface-container'
                                        }`}
                                    >
                                        {person === activePerson ? `${person} (You)` : person}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Date & Time of Payment */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30">
                        <CompactDateTimePicker
                            value={expenseDateTime}
                            onChange={setExpenseDateTime}
                        />
                    </div>

                    {/* Submit Button */}
                    <button
                        type="submit"
                        disabled={addExpenseMutation.isPending}
                        className="w-full h-12 rounded-xl bg-primary text-on-primary font-semibold text-sm shadow-xs hover:bg-primary-container active:scale-[0.99] transition-[transform,colors] flex items-center justify-center gap-2 cursor-pointer"
                    >
                        <AppIcon name="add_circle" className="text-[20px]" />
                        <span>
                            {addExpenseMutation.isPending ? 'Recording...' : 'Record Expense'}
                        </span>
                    </button>
                </form>
            )}

            {/* MODE 3: Personal Money Lent / Borrowed (IOU) Form */}
            {mode === 'lend' && (
                <form onSubmit={handleLoanSubmit} className="space-y-4">
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-on-surface-variant">
                                Personal tracker (across rooms)
                            </span>
                            <button
                                type="button"
                                onClick={() => setActiveTab('loans')}
                                className="text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                            >
                                <span>View Ledger</span>
                                <AppIcon name="arrow_forward" className="text-[14px]" />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/30">
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('selection');
                                    setLoanDirection('LENT');
                                }}
                                className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                    loanDirection === 'LENT'
                                        ? 'bg-primary text-on-primary shadow-2xs'
                                        : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                            >
                                <AppIcon name="arrow_upward" className="text-[15px]" />
                                <span>I Lent Money</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('selection');
                                    setLoanDirection('BORROWED');
                                }}
                                className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                    loanDirection === 'BORROWED'
                                        ? 'bg-error text-on-error shadow-2xs'
                                        : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                            >
                                <AppIcon name="arrow_downward" className="text-[15px]" />
                                <span>I Borrowed</span>
                            </button>
                        </div>
                    </div>

                    {/* Amount Input */}
                    <AmountInputCard
                        label={loanDirection === 'LENT' ? 'Amount You Lent' : 'Amount You Borrowed'}
                        currencyCode={activeCurrency}
                        value={loanAmount}
                        onChangeValue={setLoanAmount}
                        increments={[100, 500, 1000, 5000]}
                    />

                    {/* Borrower / Lender Name */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-2.5">
                        <label className="text-xs font-semibold text-on-surface-variant block">
                            {loanDirection === 'LENT' ? 'Lent To (Anyone)' : 'Borrowed From (Anyone)'} *
                        </label>
                        <input
                            type="text"
                            required
                            value={loanCounterparty}
                            onChange={(e) => setLoanCounterparty(e.target.value)}
                            placeholder="e.g. Rohan, Cousin, Office Friend..."
                            className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:border-primary"
                        />
                        {loanSuggestions.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                                {loanSuggestions.map((personName) => (
                                    <button
                                        key={personName}
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('selection');
                                            setLoanCounterparty(personName);
                                        }}
                                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 cursor-pointer transition-colors ${
                                            loanCounterparty.toLowerCase() === personName.toLowerCase()
                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                : 'bg-surface-container-low text-on-surface border-outline-variant/25 hover:bg-surface-container'
                                        }`}
                                    >
                                        {personName}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Reason, Due Date & UPI */}
                    <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 space-y-3">
                        <div>
                            <label className="text-xs font-semibold text-on-surface-variant block mb-1.5">
                                Reason / Note
                            </label>
                            <input
                                type="text"
                                value={loanNote}
                                onChange={(e) => setLoanNote(e.target.value)}
                                placeholder="e.g. Emergency cab, concert ticket, rent help..."
                                className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:border-primary"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                            <div>
                                <label className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                                    Return By (Optional)
                                </label>
                                <input
                                    type="date"
                                    value={loanDueDate}
                                    onChange={(e) => setLoanDueDate(e.target.value)}
                                    className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                                    Their UPI ID (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={loanUpiId}
                                    onChange={(e) => setLoanUpiId(e.target.value)}
                                    placeholder="name@bank"
                                    className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                                />
                            </div>
                        </div>
                    </div>

                    {!isOnline && (
                        <div className="p-2.5 rounded-xl bg-surface-container border border-outline-variant/30 flex items-center gap-2 text-xs text-on-surface-variant">
                            <AppIcon name="cloud_off" className="text-[16px] text-error shrink-0" />
                            <span>Recording new loans requires an active internet connection.</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={!isOnline || createLoanMutation.isPending}
                        className="w-full h-12 rounded-xl bg-primary text-on-primary font-semibold text-sm shadow-xs hover:bg-primary-container active:scale-[0.99] transition-[transform,colors] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <AppIcon name="handshake" className="text-[20px]" />
                        <span>
                            {createLoanMutation.isPending
                                ? 'Saving...'
                                : loanDirection === 'BORROWED'
                                  ? 'Record Borrowed'
                                  : 'Record Money Lent'}
                        </span>
                    </button>
                </form>
            )}

            <ReceiptSplitterModal
                isOpen={showReceiptSplitter}
                onClose={() => setShowReceiptSplitter(false)}
                people={people}
                activePerson={activePerson}
                currencyCode={activeCurrency}
                onApplySplit={handleApplyReceiptSplit}
                onToast={showToast}
            />
        </div>
    );
}

export default AddPage;
