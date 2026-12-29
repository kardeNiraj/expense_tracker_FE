import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { queryKeys } from './queries';
import { getActiveGroupId } from '../utils/authStorage';
import {
    removeCustomCategoryMeta,
    setCustomCategoryIcons,
    setCustomCategoryMeta,
} from '../utils/formatters';
import {
    learnLocalCategoryKeywords,
    removeCustomCategoryKeywords,
    setCustomCategoryKeywords,
} from '../utils/categoryKeywords';
import {
    enqueueOfflineMutation,
    processOfflineQueue,
} from '../utils/offlineQueue';
import {
    applySplitAddToCaches,
    applySplitRemoveToCaches,
    applySplitTransformToCaches,
    findCachedSplitById,
    withPaymentSentStatus,
    withSettlementStatus,
    withUpdatedSplitFields,
} from '../utils/splitCacheHelpers';
import { notifyPaymentSentApi } from './pushApi';
import type {
    AddExpensePayload,
    AddSplitPayload,
    AddContributionPayload,
    SettleParticipantPayload,
    UpdateUpiPayload,
    UpdateSplitPayload,
    Split,
    SpendingsData,
    ExpenseRecord,
    GenerateQuickExpenseTokenPayload,
    QuickExpenseIntegrationData,
    QuickExpensePayload,
    QuickExpenseResponse,
    BulkRecategorizePayload,
    BulkRecategorizeResponse,
    NotifyPaymentSentPayload,
    NotifyPaymentSentResponse,
} from './types';

function createClientId(prefix: string): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `${prefix}_${crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

// Per-invocation WeakMaps avoid module-global race conditions across rapid mutations
const preparedExpenseMap = new WeakMap<AddExpensePayload, AddExpensePayload>();
const preparedSplitMap = new WeakMap<AddSplitPayload, AddSplitPayload>();
const previousUpiMap = new WeakMap<UpdateUpiPayload, string | undefined>();
const previousDeletedSplitMap = new WeakMap<object, Split | undefined>();
const previousUpdatedSplitMap = new WeakMap<UpdateSplitPayload, Split | undefined>();

function createOptimisticSplit(payload: AddSplitPayload): Split {
    let settlements: {
        from: string;
        to: string;
        amount: number;
        status: 'PENDING';
    }[];

    if (payload.splitMode === 'CUSTOM' && payload.customShares && payload.customShares.length > 0) {
        const shareMap = new Map(payload.customShares.map((cs) => [cs.person.toLowerCase(), cs.share]));
        settlements = payload.participants
            .filter((p) => p.toLowerCase() !== payload.paidBy.toLowerCase())
            .map((debtor) => ({
                from: debtor,
                to: payload.paidBy,
                amount: shareMap.get(debtor.toLowerCase()) || 0,
                status: 'PENDING' as const,
            }))
            .filter((s) => s.amount > 0);
    } else {
        const participantCount = payload.participants.length || 1;
        const perPerson = Math.round((payload.amount / participantCount) * 100) / 100;

        settlements = payload.participants
            .filter((p) => p.toLowerCase() !== payload.paidBy.toLowerCase())
            .map((debtor) => ({
                from: debtor,
                to: payload.paidBy,
                amount: perPerson,
                status: 'PENDING' as const,
            }));
    }

    const splitId = payload.splitId || createClientId('split');
    const nativeCurr = payload.nativeCurrency || 'INR';
    const loggedCurr = payload.currency || nativeCurr;
    const rate = payload.exchangeRate && payload.exchangeRate > 0 ? payload.exchangeRate : 1;

    return {
        splitId,
        groupId: payload.groupId ?? getActiveGroupId(),
        description: payload.description,
        category: payload.category,
        totalAmount: payload.amount,
        currency: loggedCurr,
        originalTotalAmount: payload.originalAmount ?? payload.amount,
        nativeCurrency: nativeCurr,
        exchangeRate: rate,
        countryCode: payload.countryCode ?? null,
        paidBy: payload.paidBy,
        createdBy: payload.createdBy,
        participants: payload.participants,
        contributions: payload.contributions || [],
        settlements: settlements.map((st) => ({
            ...st,
            originalAmount:
                loggedCurr === nativeCurr
                    ? st.amount
                    : Math.round((st.amount / rate) * 100) / 100,
        })),
        status: 'ACTIVE',
        timestamp: payload.timestamp || new Date().toISOString(),
    };
}

// 1. ADD EXPENSE MUTATION WITH WRITE-AHEAD QUEUE & OPTIMISTIC UI
export function useAddExpenseMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: AddExpensePayload) => {
            const payload = preparedExpenseMap.get(variables) || {
                ...variables,
                groupId: variables.groupId ?? getActiveGroupId(),
                expenseId: variables.expenseId || createClientId('exp'),
                timestamp: variables.timestamp || new Date().toISOString(),
            };
            preparedExpenseMap.delete(variables);

            enqueueOfflineMutation('ADD_EXPENSE', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for ADD_EXPENSE:', err);
                });
            }, 50);

            return { message: 'Saved and queued for sync', status: 'queued', offline: true };
        },
        onMutate: async (newExpense) => {
            const groupId = newExpense.groupId ?? getActiveGroupId();
            const prepared: AddExpensePayload = {
                ...newExpense,
                groupId,
                expenseId: newExpense.expenseId || createClientId('exp'),
                timestamp: newExpense.timestamp || new Date().toISOString(),
            };
            preparedExpenseMap.set(newExpense, prepared);
            learnLocalCategoryKeywords(prepared.category, prepared.description);

            const spendingsKey = queryKeys.spendings(prepared.payee, groupId);
            const prevSpendings = queryClient.getQueryData<SpendingsData>(spendingsKey);

            await queryClient.cancelQueries({ queryKey: ['spendings'] });

            if (prevSpendings) {
                const newRecord: ExpenseRecord = {
                    category: prepared.category,
                    amount: prepared.amount,
                    description: prepared.description,
                    timestamp: prepared.timestamp,
                    isSplitRow: false,
                };
                queryClient.setQueryData<SpendingsData>(spendingsKey, {
                    ...prevSpendings,
                    today: prevSpendings.today + prepared.amount,
                    currentMonth: prevSpendings.currentMonth + prepared.amount,
                    total: prevSpendings.total + prepared.amount,
                    ...(typeof prevSpendings.directToday === 'number'
                        ? { directToday: prevSpendings.directToday + prepared.amount }
                        : {}),
                    ...(typeof prevSpendings.directCurrentMonth === 'number'
                        ? { directCurrentMonth: prevSpendings.directCurrentMonth + prepared.amount }
                        : {}),
                    ...(typeof prevSpendings.directTotal === 'number'
                        ? { directTotal: prevSpendings.directTotal + prepared.amount }
                        : {}),
                    ...(typeof prevSpendings.directExpensesCount === 'number'
                        ? { directExpensesCount: prevSpendings.directExpensesCount + 1 }
                        : {}),
                    todayExpensesCount: prevSpendings.todayExpensesCount + 1,
                    totalExpensesCount: prevSpendings.totalExpensesCount + 1,
                    recentExpenses: [newRecord, ...(prevSpendings.recentExpenses || [])],
                    ...(prevSpendings.allExpenses
                        ? { allExpenses: [newRecord, ...prevSpendings.allExpenses] }
                        : {}),
                });
            }

            return { prevSpendings, spendingsKey };
        },
        onError: (_err, _vars, context) => {
            if (context?.spendingsKey && context.prevSpendings !== undefined) {
                queryClient.setQueryData(context.spendingsKey, context.prevSpendings);
            }
        },
        onSuccess: () => {
            // Optimistic state is safely rendered and stored in IndexedDB.
            // Canonical data is updated when processOfflineQueue succeeds in background.
        },
    });
}

// 2. ADD SPLIT MUTATION WITH WRITE-AHEAD QUEUE & OPTIMISTIC UI
export function useAddSplitMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: AddSplitPayload) => {
            const payload = preparedSplitMap.get(variables) || {
                ...variables,
                groupId: variables.groupId ?? getActiveGroupId(),
                splitId: variables.splitId || createClientId('split'),
                timestamp: variables.timestamp || new Date().toISOString(),
            };
            preparedSplitMap.delete(variables);

            enqueueOfflineMutation('ADD_SPLIT', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for ADD_SPLIT:', err);
                });
            }, 50);

            return { ...createOptimisticSplit(payload), offline: true };
        },
        onMutate: async (newSplitPayload) => {
            const groupId = newSplitPayload.groupId ?? getActiveGroupId();
            const prepared: AddSplitPayload = {
                ...newSplitPayload,
                groupId,
                splitId: newSplitPayload.splitId || createClientId('split'),
                timestamp: newSplitPayload.timestamp || new Date().toISOString(),
            };
            preparedSplitMap.set(newSplitPayload, prepared);
            learnLocalCategoryKeywords(prepared.category, prepared.description);

            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            const spendingsKey = queryKeys.spendings(prepared.paidBy, groupId);
            const prevSpendings = prepared.recordExpense
                ? queryClient.getQueryData<SpendingsData>(spendingsKey)
                : undefined;

            await queryClient.cancelQueries({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: ['spendings'] });

            const optimisticSplit = createOptimisticSplit(prepared);

            // Optimistically update all matching splits queries (respecting status/person filters)
            applySplitAddToCaches(queryClient, optimisticSplit);

            // Optimistically update spendings if recordExpense is true
            if (prepared.recordExpense && prevSpendings) {
                const splitRecord: ExpenseRecord = {
                    category: prepared.category,
                    amount: prepared.amount,
                    description: `${prepared.description} (Split: ${optimisticSplit.splitId})`,
                    timestamp: prepared.timestamp,
                    isSplitRow: true,
                };
                queryClient.setQueryData<SpendingsData>(spendingsKey, {
                    ...prevSpendings,
                    today: prevSpendings.today + prepared.amount,
                    currentMonth: prevSpendings.currentMonth + prepared.amount,
                    total: prevSpendings.total + prepared.amount,
                    ...(typeof prevSpendings.splitRecordedTotal === 'number'
                        ? { splitRecordedTotal: prevSpendings.splitRecordedTotal + prepared.amount }
                        : {}),
                    todayExpensesCount: prevSpendings.todayExpensesCount + 1,
                    totalExpensesCount: prevSpendings.totalExpensesCount + 1,
                    recentExpenses: [splitRecord, ...(prevSpendings.recentExpenses || [])],
                    ...(prevSpendings.allExpenses
                        ? { allExpenses: [splitRecord, ...prevSpendings.allExpenses] }
                        : {}),
                });
            }

            return { optimisticSplit, previousSplits, prevSpendings, spendingsKey };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
            if (context?.spendingsKey && context.prevSpendings !== undefined) {
                queryClient.setQueryData(context.spendingsKey, context.prevSpendings);
            }
        },
        onSuccess: () => {
            // Optimistic state is safely rendered and stored in IndexedDB.
            // Canonical data is updated when processOfflineQueue succeeds in background.
        },
    });
}

// 3. ADD CONTRIBUTION MUTATION WITH WRITE-AHEAD QUEUE
export function useAddContributionMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async ({ splitId, groupId, person, amount }: AddContributionPayload) => {
            const payload: AddContributionPayload = {
                splitId,
                groupId: groupId ?? getActiveGroupId(),
                person,
                amount,
            };
            enqueueOfflineMutation('ADD_CONTRIBUTION', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for ADD_CONTRIBUTION:', err);
                });
            }, 50);

            return { splitId, offline: true } as Split & { offline?: boolean };
        },
        onMutate: async (newContribution) => {
            const groupId = newContribution.groupId ?? getActiveGroupId();
            const detailKey = queryKeys.splitDetails(newContribution.splitId, groupId);
            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            const previousSplitDetail = queryClient.getQueryData<Split>(detailKey);
            await queryClient.cancelQueries({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: detailKey });

            applySplitTransformToCaches(
                queryClient,
                newContribution.splitId,
                (s) => ({
                    ...s,
                    contributions: [
                        ...(s.contributions || []),
                        { person: newContribution.person, amount: newContribution.amount },
                    ],
                }),
                undefined,
                groupId
            );
            return { previousSplits, detailKey, previousSplitDetail };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
            if (context?.detailKey && context.previousSplitDetail !== undefined) {
                queryClient.setQueryData(context.detailKey, context.previousSplitDetail);
            }
        },
        onSuccess: () => {
            // Handled when processOfflineQueue invalidates queries
        },
    });
}

// 4. SETTLE PARTICIPANT MUTATION WITH WRITE-AHEAD QUEUE
export function useSettleParticipantMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: SettleParticipantPayload) => {
            const payload: SettleParticipantPayload = {
                ...variables,
                groupId: variables.groupId ?? getActiveGroupId(),
            };
            enqueueOfflineMutation('SETTLE_PARTICIPANT', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for SETTLE_PARTICIPANT:', err);
                });
            }, 50);

            return { splitId: payload.splitId, offline: true } as Split & { offline?: boolean };
        },
        onMutate: async (variables) => {
            const groupId = variables.groupId ?? getActiveGroupId();
            const detailKey = queryKeys.splitDetails(variables.splitId, groupId);
            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            const previousSplitDetail = queryClient.getQueryData<Split>(detailKey);
            await queryClient.cancelQueries({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: detailKey });

            // Optimistically update splits and detail caches cleanly across status filters
            applySplitTransformToCaches(
                queryClient,
                variables.splitId,
                (s) =>
                    withSettlementStatus(s, variables.from, variables.to, variables.settled !== false, {
                        settledCurrency: variables.settledCurrency,
                        settlementMode: variables.settlementMode,
                    }),
                undefined,
                groupId
            );
            return { previousSplits, detailKey, previousSplitDetail };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
            if (context?.detailKey && context.previousSplitDetail !== undefined) {
                queryClient.setQueryData(context.detailKey, context.previousSplitDetail);
            }
        },
        onSuccess: () => {
            // Handled when processOfflineQueue invalidates queries
        },
    });
}

// 4b. MARK PAYMENT SENT (INTERMEDIATE STATUS) + PUSH ALERT TO CREDITOR
export function useMarkPaymentSentMutation() {
    const queryClient = useQueryClient();

    return useMutation<
        NotifyPaymentSentResponse,
        Error,
        NotifyPaymentSentPayload,
        { previousSplits: [readonly unknown[], Split[] | undefined][] }
    >({
        mutationFn: (payload) => notifyPaymentSentApi(payload),
        onMutate: async (payload) => {
            const groupId = payload.groupId ?? getActiveGroupId();
            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: ['splits'] });

            const targetSplitIds = [
                ...(payload.splitId ? [payload.splitId] : []),
                ...(Array.isArray(payload.splitIds) ? payload.splitIds : []),
            ].filter(Boolean);

            if (targetSplitIds.length > 0) {
                for (const id of targetSplitIds) {
                    applySplitTransformToCaches(
                        queryClient,
                        id,
                        (s) =>
                            withPaymentSentStatus(s, payload.from, payload.to, {
                                settledCurrency: payload.settledCurrency,
                            }),
                        undefined,
                        groupId
                    );
                }
            } else {
                for (const [key, list] of previousSplits) {
                    if (!Array.isArray(list)) continue;
                    queryClient.setQueryData<Split[]>(
                        key,
                        list.map((sp) =>
                            withPaymentSentStatus(sp, payload.from, payload.to, {
                                settledCurrency: payload.settledCurrency,
                            })
                        )
                    );
                }
            }
            return { previousSplits };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['splits'] });
            queryClient.invalidateQueries({ queryKey: ['split'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['people'] });
        },
    });
}

// 5. UPDATE UPI MUTATION WITH WRITE-AHEAD QUEUE
export function useUpdateUpiMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: UpdateUpiPayload) => {
            const { name, upiId, requestedBy } = variables;
            const groupId = variables.groupId ?? getActiveGroupId();
            const previousUpiId = previousUpiMap.get(variables);
            previousUpiMap.delete(variables);

            const payload = { name, upiId, groupId, requestedBy, previousUpiId };
            enqueueOfflineMutation('UPDATE_UPI', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for UPDATE_UPI:', err);
                });
            }, 50);

            return { message: 'UPI saved locally and queued for sync', status: 'queued', offline: true };
        },
        onMutate: async (variables) => {
            const { name, upiId } = variables;
            const groupId = variables.groupId ?? getActiveGroupId();
            const peopleKey = queryKeys.peopleDetails(groupId);
            const prevPeople = queryClient.getQueryData<{ name: string; upiId?: string | null }[]>(peopleKey);
            const prevPerson = prevPeople?.find(
                (p) => p.name.trim().toLowerCase() === name.trim().toLowerCase()
            );
            previousUpiMap.set(variables, prevPerson?.upiId ?? undefined);

            await queryClient.cancelQueries({ queryKey: peopleKey });

            queryClient.setQueriesData<{ name: string; upiId?: string | null }[]>(
                { queryKey: peopleKey },
                (old) => {
                    if (!old) return old;
                    return old.map((p) => {
                        if (p.name.trim().toLowerCase() === name.trim().toLowerCase()) {
                            return { ...p, upiId };
                        }
                        return p;
                    });
                }
            );

            return { prevPeople, peopleKey };
        },
        onError: (_err, _vars, context) => {
            if (context?.peopleKey && context.prevPeople !== undefined) {
                queryClient.setQueryData(context.peopleKey, context.prevPeople);
            }
        },
        onSuccess: () => {
            // Handled when processOfflineQueue invalidates queries
        },
    });
}

// 6. DELETE SPLIT MUTATION WITH WRITE-AHEAD QUEUE
export function useDeleteSplitMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: { splitId: string; groupId?: string | null; requestedBy?: string }) => {
            const { splitId, requestedBy } = variables;
            const groupId = variables.groupId ?? getActiveGroupId();
            const previousSplit = previousDeletedSplitMap.get(variables);
            previousDeletedSplitMap.delete(variables);

            const payload = { splitId, groupId, requestedBy, previousSplit };
            enqueueOfflineMutation('DELETE_SPLIT', payload);

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for DELETE_SPLIT:', err);
                });
            }, 50);

            return { success: true, message: `Split ${splitId} deleted locally`, offline: true };
        },
        onMutate: async (variables) => {
            const { splitId } = variables;
            const groupId = variables.groupId ?? getActiveGroupId();
            const detailKey = queryKeys.splitDetails(splitId, groupId);
            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            const previousSplitDetail = queryClient.getQueryData<Split>(detailKey);
            const previousSplit = findCachedSplitById(queryClient, splitId, groupId);
            previousDeletedSplitMap.set(variables, previousSplit);

            await queryClient.cancelQueries({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: detailKey });

            // Optimistically remove deleted split from all matching splits caches & detail cache
            applySplitRemoveToCaches(queryClient, splitId, groupId);

            return { previousSplits, detailKey, previousSplitDetail };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
            if (context?.detailKey && context.previousSplitDetail !== undefined) {
                queryClient.setQueryData(context.detailKey, context.previousSplitDetail);
            }
        },
        onSuccess: () => {
            // Handled when processOfflineQueue invalidates queries
        },
    });
}

// 7. UPDATE SPLIT MUTATION WITH WRITE-AHEAD QUEUE
export function useUpdateSplitMutation() {
    const queryClient = useQueryClient();

    return useMutation({
        networkMode: 'always',
        mutationFn: async (variables: UpdateSplitPayload) => {
            const groupId = variables.groupId ?? getActiveGroupId();
            const previousSplit = previousUpdatedSplitMap.get(variables);
            previousUpdatedSplitMap.delete(variables);

            enqueueOfflineMutation('UPDATE_SPLIT', { ...variables, groupId, previousSplit });

            setTimeout(() => {
                processOfflineQueue(queryClient).catch((err) => {
                    console.warn('[Queue] Background sync error for UPDATE_SPLIT:', err);
                });
            }, 50);

            return { success: true, data: variables as unknown as Split, offline: true };
        },
        onMutate: async (payload) => {
            const groupId = payload.groupId ?? getActiveGroupId();
            const detailKey = queryKeys.splitDetails(payload.splitId, groupId);
            const previousSplits = queryClient.getQueriesData<Split[]>({ queryKey: ['splits'] });
            const previousSplitDetail = queryClient.getQueryData<Split>(detailKey);
            const previousSplit = findCachedSplitById(queryClient, payload.splitId, groupId);
            previousUpdatedSplitMap.set(payload, previousSplit);

            await queryClient.cancelQueries({ queryKey: ['splits'] });
            await queryClient.cancelQueries({ queryKey: detailKey });

            // Optimistically update split across list and detail caches
            applySplitTransformToCaches(
                queryClient,
                payload.splitId,
                (s) => withUpdatedSplitFields(s, payload),
                undefined,
                groupId
            );

            return { previousSplits, detailKey, previousSplitDetail };
        },
        onError: (_err, _vars, context) => {
            if (context?.previousSplits) {
                for (const [key, data] of context.previousSplits) {
                    queryClient.setQueryData(key, data);
                }
            }
            if (context?.detailKey && context.previousSplitDetail !== undefined) {
                queryClient.setQueryData(context.detailKey, context.previousSplitDetail);
            }
        },
        onSuccess: () => {
            // Handled when processOfflineQueue invalidates queries
        },
    });
}

// 7. Generate or fetch personal Webhook token for UPI Quick Expense
export function useGenerateQuickExpenseTokenMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: GenerateQuickExpenseTokenPayload) =>
            apiFetch<QuickExpenseIntegrationData>('/integrations/quick-expense/token', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        onSuccess: (_data, variables) => {
            const activeGroupId = variables.groupId || getActiveGroupId();
            queryClient.invalidateQueries({
                queryKey: ['quick-expense-integration', activeGroupId || '__default__'],
            });
        },
    });
}

// 8. Rotate Webhook token
export function useRotateQuickExpenseTokenMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: GenerateQuickExpenseTokenPayload) =>
            apiFetch<QuickExpenseIntegrationData>('/integrations/quick-expense/rotate', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        onSuccess: (_data, variables) => {
            const activeGroupId = variables.groupId || getActiveGroupId();
            queryClient.invalidateQueries({
                queryKey: ['quick-expense-integration', activeGroupId || '__default__'],
            });
        },
    });
}

// 9. Revoke Webhook token
export function useRevokeQuickExpenseTokenMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: { groupId?: string }) =>
            apiFetch<{ success: boolean; message: string }>('/integrations/quick-expense/revoke', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        onSuccess: (_data, variables) => {
            const activeGroupId = variables.groupId || getActiveGroupId();
            queryClient.invalidateQueries({
                queryKey: ['quick-expense-integration', activeGroupId || '__default__'],
            });
        },
    });
}

// 10. Test Quick Expense webhook
export function useTestQuickExpenseMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ token, payload }: { token: string; payload: QuickExpensePayload }) =>
            apiFetch<QuickExpenseResponse>('/quick-expense', {
                method: 'POST',
                headers: {
                    'x-webhook-token': token,
                },
                body: JSON.stringify(payload),
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['spends'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['tripInfo'] });
        },
    });
}

// 11. Undo Quick Expense webhook transaction
export function useUndoQuickExpenseMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ token, expenseId }: { token: string; expenseId: string }) =>
            apiFetch<{ success: boolean; message: string }>('/quick-expense/undo', {
                method: 'POST',
                headers: {
                    'x-webhook-token': token,
                },
                body: JSON.stringify({ expenseId }),
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['spends'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['tripInfo'] });
        },
    });
}

// 12. Delete Personal Expense Mutation
export function useDeleteExpenseMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({
            expenseId,
            requestedBy,
            groupId,
        }: {
            expenseId: string;
            requestedBy?: string;
            groupId?: string | null;
        }) => {
            const params = new URLSearchParams();
            if (requestedBy) params.set('requestedBy', requestedBy);
            if (groupId) params.set('groupId', groupId);
            const qs = params.toString();
            return apiFetch<{ success: boolean; message: string }>(
                `/expenses/${encodeURIComponent(expenseId)}${qs ? `?${qs}` : ''}`,
                {
                    method: 'DELETE',
                    headers: groupId ? { 'x-group-id': groupId } : undefined,
                }
            );
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['spendings'] });
            queryClient.invalidateQueries({ queryKey: ['spends'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
            queryClient.invalidateQueries({ queryKey: ['trip-info'] });
            queryClient.invalidateQueries({ queryKey: ['tripInfo'] });
            queryClient.invalidateQueries({ queryKey: ['people'] });
        },
    });
}

// 13. Update Personal Expense Mutation
export function useUpdateExpenseMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({
            expenseId,
            amount,
            description,
            category,
            timestamp,
            requestedBy,
            groupId,
            currency,
            originalAmount,
            nativeCurrency,
            exchangeRate,
            rateSource,
            rateTimestamp,
            countryCode,
        }: {
            expenseId: string;
            amount?: number;
            description?: string;
            category?: string;
            timestamp?: string;
            requestedBy?: string;
            groupId?: string | null;
            currency?: string;
            originalAmount?: number;
            nativeCurrency?: string;
            exchangeRate?: number;
            rateSource?: string | null;
            rateTimestamp?: string | null;
            countryCode?: string | null;
        }) => {
            const params = new URLSearchParams();
            if (requestedBy) params.set('requestedBy', requestedBy);
            if (groupId) params.set('groupId', groupId);
            const qs = params.toString();
            return apiFetch<{ success: boolean; message: string; data?: Record<string, unknown> }>(
                `/expenses/${encodeURIComponent(expenseId)}${qs ? `?${qs}` : ''}`,
                {
                    method: 'PUT',
                    headers: groupId ? { 'x-group-id': groupId } : undefined,
                    body: JSON.stringify({
                        amount,
                        description,
                        category,
                        timestamp,
                        requestedBy,
                        groupId,
                        currency,
                        originalAmount,
                        nativeCurrency,
                        exchangeRate,
                        rateSource,
                        rateTimestamp,
                        countryCode,
                    }),
                }
            );
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['spendings'] });
            queryClient.invalidateQueries({ queryKey: ['spends'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
            queryClient.invalidateQueries({ queryKey: ['trip-info'] });
            queryClient.invalidateQueries({ queryKey: ['tripInfo'] });
            queryClient.invalidateQueries({ queryKey: ['people'] });
        },
    });
}

// 14. Create Loan / Lend Money Mutation
export function useCreateLoanMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: import('./types').CreateLoanPayload) =>
            apiFetch<import('./types').LoanRecord>('/loans', {
                method: 'POST',
                body: JSON.stringify({
                    ...payload,
                    loanId:
                        payload.loanId ||
                        `loan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                }),
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['loans'] });
        },
    });
}

// 15. Update Loan Mutation
export function useUpdateLoanMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ loanId, ...patch }: import('./types').UpdateLoanPayload) =>
            apiFetch<import('./types').LoanRecord>(
                `/loans/${encodeURIComponent(loanId)}`,
                {
                    method: 'PUT',
                    body: JSON.stringify(patch),
                }
            ),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['loans'] });
        },
    });
}

// 16. Add Partial Loan Repayment Mutation
export function useAddLoanRepaymentMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ loanId, ...body }: import('./types').AddLoanRepaymentPayload) =>
            apiFetch<import('./types').LoanRecord>(
                `/loans/${encodeURIComponent(loanId)}/repayments`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        ...body,
                        repaymentId:
                            body.repaymentId ||
                            `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    }),
                }
            ),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['loans'] });
        },
    });
}

// 17. Settle Full Loan Remaining Balance Mutation
export function useSettleLoanMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (loanId: string) =>
            apiFetch<import('./types').LoanRecord>(
                `/loans/${encodeURIComponent(loanId)}/settle`,
                {
                    method: 'PATCH',
                }
            ),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['loans'] });
        },
    });
}

// 18. Delete Loan Mutation
export function useDeleteLoanMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (loanId: string) =>
            apiFetch<{ loanId: string; deleted: boolean }>(
                `/loans/${encodeURIComponent(loanId)}`,
                {
                    method: 'DELETE',
                }
            ),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['loans'] });
        },
    });
}

// 19. Bulk / Cross-Room Expense Categorization Mutation
export function useBulkRecategorizeMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: BulkRecategorizePayload) =>
            apiFetch<BulkRecategorizeResponse>('/personal/recategorize', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        onSuccess: (res) => {
            if (res?.categoryKeywords) {
                setCustomCategoryKeywords(res.categoryKeywords);
            }
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['spendings'] });
            queryClient.invalidateQueries({ queryKey: ['splits'] });
            queryClient.invalidateQueries({ queryKey: ['split'] });
            queryClient.invalidateQueries({ queryKey: ['categories'] });
        },
    });
}

// 20. Add Custom Category Mutation (with optional icon, theme color & keywords)
export function useAddCategoryMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (
            input:
                | string
                | { name: string; icon?: string | null; color?: string | null; keywords?: string[] }
        ) => {
            const body =
                typeof input === 'string'
                    ? { name: input }
                    : {
                          name: input.name,
                          ...(input.icon ? { icon: input.icon } : {}),
                          ...(input.color ? { color: input.color } : {}),
                          ...(Array.isArray(input.keywords) && input.keywords.length > 0
                              ? { keywords: input.keywords }
                              : {}),
                      };
            return apiFetch<{
                category: string;
                icon: string | null;
                color?: string | null;
                keywords?: string[];
                categories: string[];
                categoryIcons?: Record<string, string>;
                categoryMeta?: Record<string, { icon?: string | null; color?: string | null }>;
                categoryKeywords?: Record<string, string[]>;
                customCategories?: string[];
            }>('/categories', {
                method: 'POST',
                body: JSON.stringify(body),
            });
        },
        onSuccess: (res) => {
            if (res?.categoryMeta) {
                setCustomCategoryMeta(res.categoryMeta, false);
            } else if (res?.category && (res?.icon || res?.color)) {
                setCustomCategoryMeta({
                    [res.category]: { icon: res.icon, color: res.color },
                });
            }
            if (res?.categoryIcons) {
                setCustomCategoryIcons(res.categoryIcons, false);
            }
            if (res?.categoryKeywords) {
                setCustomCategoryKeywords(res.categoryKeywords, false);
            } else if (res?.category && Array.isArray(res?.keywords)) {
                setCustomCategoryKeywords({ [res.category]: res.keywords });
            }
            if (Array.isArray(res?.categories)) {
                queryClient.setQueryData(queryKeys.categories(false), res.categories);
                queryClient.setQueryData(queryKeys.categories(true), res.categories);
            }
            queryClient.invalidateQueries({ queryKey: ['categories'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
        },
    });
}

// 20b. Update / Rename Custom Category Mutation
export function useUpdateCategoryMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: {
            currentName: string;
            name?: string;
            icon?: string | null;
            color?: string | null;
            keywords?: string[];
        }) =>
            apiFetch<{
                previousName: string;
                category: string;
                icon: string | null;
                color?: string | null;
                keywords?: string[];
                categories: string[];
                categoryIcons?: Record<string, string>;
                categoryMeta?: Record<string, { icon?: string | null; color?: string | null }>;
                categoryKeywords?: Record<string, string[]>;
                customCategories?: string[];
            }>('/categories', {
                method: 'PATCH',
                body: JSON.stringify(input),
            }),
        onSuccess: (res) => {
            if (res?.previousName && res.previousName !== res.category) {
                removeCustomCategoryMeta(res.previousName);
                removeCustomCategoryKeywords(res.previousName);
            }
            if (res?.categoryMeta) {
                setCustomCategoryMeta(res.categoryMeta, false);
            } else if (res?.category && (res?.icon || res?.color)) {
                setCustomCategoryMeta({
                    [res.category]: { icon: res.icon, color: res.color },
                });
            }
            if (res?.categoryKeywords) {
                setCustomCategoryKeywords(res.categoryKeywords, false);
            }
            if (Array.isArray(res?.categories)) {
                queryClient.setQueryData(queryKeys.categories(false), res.categories);
                queryClient.setQueryData(queryKeys.categories(true), res.categories);
            }
            queryClient.invalidateQueries({ queryKey: ['categories'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['spendings'] });
            queryClient.invalidateQueries({ queryKey: ['splits'] });
            queryClient.invalidateQueries({ queryKey: ['split'] });
        },
    });
}

// 20c. Delete Custom Category Mutation
export function useDeleteCategoryMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (name: string) =>
            apiFetch<{
                deletedCategory: string;
                clearedExpensesCount: number;
                clearedSplitsCount: number;
                categories: string[];
                categoryIcons?: Record<string, string>;
                categoryMeta?: Record<string, { icon?: string | null; color?: string | null }>;
                categoryKeywords?: Record<string, string[]>;
                customCategories?: string[];
            }>(`/categories?name=${encodeURIComponent(name)}`, {
                method: 'DELETE',
                body: JSON.stringify({ name }),
            }),
        onSuccess: (res, deletedName) => {
            removeCustomCategoryMeta(res?.deletedCategory || deletedName);
            removeCustomCategoryKeywords(res?.deletedCategory || deletedName);
            if (res?.categoryMeta) {
                setCustomCategoryMeta(res.categoryMeta, false);
            }
            if (res?.categoryKeywords) {
                setCustomCategoryKeywords(res.categoryKeywords, false);
            }
            if (Array.isArray(res?.categories)) {
                queryClient.setQueryData(queryKeys.categories(false), res.categories);
                queryClient.setQueryData(queryKeys.categories(true), res.categories);
            }
            queryClient.invalidateQueries({ queryKey: ['categories'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: ['spendings'] });
            queryClient.invalidateQueries({ queryKey: ['splits'] });
            queryClient.invalidateQueries({ queryKey: ['split'] });
        },
    });
}

// 21. Sync Category Keywords from Tagged Expense History Mutation
export function useSyncCategoryKeywordsMutation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () =>
            apiFetch<{
                updatedCount: number;
                categories: string[];
                keywords: Record<string, string[]>;
            }>('/categories/sync-keywords', {
                method: 'POST',
            }),
        onSuccess: (res) => {
            if (res?.keywords) {
                setCustomCategoryKeywords(res.keywords, false);
            }
            if (Array.isArray(res?.categories)) {
                queryClient.setQueryData(queryKeys.categories(false), res.categories);
            }
            queryClient.invalidateQueries({ queryKey: ['categories'] });
            queryClient.invalidateQueries({ queryKey: ['personal-overview'] });
        },
    });
}

