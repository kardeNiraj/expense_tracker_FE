import React, { useState } from 'react';
import { AppIcon } from '../../../components';
import {
    useAddCategoryMutation,
    useDeleteCategoryMutation,
    useSyncCategoryKeywordsMutation,
    useUpdateCategoryMutation,
} from '../../../api';
import { DEFAULT_CATEGORIES } from '../../../config';
import {
    CATEGORY_COLOR_THEMES,
    CATEGORY_ICON_OPTIONS,
    getCategoryColorTheme,
    getCategoryMeta,
} from '../../../utils/formatters';
import { getCategoryLearnedKeywords } from '../../../utils/categoryKeywords';
import { triggerHaptic } from '../../../utils/haptics';
import { useBodyScrollLock } from '../../../utils/scrollLock';
import { useExpense } from '../../../context';

const DEFAULT_CATEGORY_LOWER_SET = new Set(
    DEFAULT_CATEGORIES.map((c) => c.trim().toLowerCase())
);

interface CategoryPickerModalProps {
    isOpen: boolean;
    onClose: () => void;
    categories: string[];
    title: string;
    subtitle?: string;
    currentCategory?: string;
    isSaving?: boolean;
    onSelectCategory: (category: string) => void | Promise<void>;
    onCategoryRenamed?: (previousName: string, nextName: string) => void;
    onCategoryDeleted?: (deletedName: string) => void;
}

export const CategoryPickerModal: React.FC<CategoryPickerModalProps> = ({
    isOpen,
    onClose,
    categories,
    title,
    subtitle,
    currentCategory,
    isSaving = false,
    onSelectCategory,
    onCategoryRenamed,
    onCategoryDeleted,
}) => {
    useBodyScrollLock(isOpen);
    const { showToast } = useExpense();
    const addCategoryMutation = useAddCategoryMutation();
    const updateCategoryMutation = useUpdateCategoryMutation();
    const deleteCategoryMutation = useDeleteCategoryMutation();
    const syncKeywordsMutation = useSyncCategoryKeywordsMutation();

    const [categoryDraft, setCategoryDraft] = useState('');
    const [pickedIcon, setPickedIcon] = useState<string | null>(null);
    const [pickedColor, setPickedColor] = useState<string | null>(null);
    const [editingCategory, setEditingCategory] = useState<string | null>(null);
    const [pendingDeleteCategory, setPendingDeleteCategory] = useState<string | null>(null);

    if (!isOpen) return null;

    const mergedCategories = Array.from(
        new Set([...categories, ...DEFAULT_CATEGORIES].map((c) => c.trim()).filter(Boolean))
    );
    const customCategories = mergedCategories.filter(
        (cat) => !DEFAULT_CATEGORY_LOWER_SET.has(cat.toLowerCase())
    );
    const defaultCategories = mergedCategories.filter((cat) =>
        DEFAULT_CATEGORY_LOWER_SET.has(cat.toLowerCase())
    );

    const previewIcon = pickedIcon || getCategoryMeta(categoryDraft).icon || 'receipt_long';
    const previewPreset = CATEGORY_ICON_OPTIONS.find((opt) => opt.icon === previewIcon);
    const previewTheme = getCategoryColorTheme(pickedColor, previewIcon);

    const resetEditor = () => {
        setEditingCategory(null);
        setCategoryDraft('');
        setPickedIcon(null);
        setPickedColor(null);
    };

    const handleCloseModal = () => {
        resetEditor();
        setPendingDeleteCategory(null);
        onClose();
    };

    const handleStartEdit = (cat: string) => {
        triggerHaptic('selection');
        const meta = getCategoryMeta(cat);
        setPendingDeleteCategory(null);
        setEditingCategory(cat);
        setCategoryDraft(cat);
        setPickedIcon(meta.icon || 'receipt_long');
        setPickedColor(meta.colorKey || null);
    };

    const handleSubmitCategory = async (e: React.FormEvent) => {
        e.preventDefault();
        const clean = categoryDraft.trim();
        if (clean.length < 2) {
            triggerHaptic('warning');
            showToast('Enter at least 2 characters for the category', 'warning');
            return;
        }
        try {
            if (editingCategory) {
                const res = await updateCategoryMutation.mutateAsync({
                    currentName: editingCategory,
                    name: clean,
                    icon: previewIcon,
                    color: previewTheme.key,
                });
                triggerHaptic('success');
                const updatedName = res?.category || clean;
                onCategoryRenamed?.(editingCategory, updatedName);
                showToast(`Updated "${updatedName}"`, 'success');
                resetEditor();
            } else {
                const res = await addCategoryMutation.mutateAsync({
                    name: clean,
                    icon: previewIcon,
                    color: previewTheme.key,
                });
                const createdName = res?.category || clean;
                triggerHaptic('success');
                resetEditor();
                await onSelectCategory(createdName);
            }
        } catch (err) {
            triggerHaptic('warning');
            showToast(
                err instanceof Error
                    ? err.message
                    : editingCategory
                      ? 'Failed to update category'
                      : 'Failed to create category',
                'error'
            );
        }
    };

    const handleConfirmDelete = async (cat: string) => {
        try {
            const res = await deleteCategoryMutation.mutateAsync(cat);
            triggerHaptic('success');
            if (editingCategory?.toLowerCase() === cat.toLowerCase()) {
                resetEditor();
            }
            setPendingDeleteCategory(null);
            onCategoryDeleted?.(res?.deletedCategory || cat);
            showToast(`Removed "${res?.deletedCategory || cat}"`, 'success');
        } catch (err) {
            triggerHaptic('warning');
            showToast(err instanceof Error ? err.message : 'Failed to remove category', 'error');
        }
    };

    const busy =
        isSaving ||
        addCategoryMutation.isPending ||
        updateCategoryMutation.isPending ||
        deleteCategoryMutation.isPending;

    const handleSyncKeywords = async () => {
        if (syncKeywordsMutation.isPending) return;
        triggerHaptic('selection');
        try {
            const res = await syncKeywordsMutation.mutateAsync();
            triggerHaptic('success');
            showToast(
                res?.updatedCount > 0
                    ? `Learned keywords synced across ${res.updatedCount} categories`
                    : 'Auto-tag keywords are already up to date',
                'success'
            );
        } catch (err) {
            triggerHaptic('warning');
            showToast(err instanceof Error ? err.message : 'Failed to sync keywords', 'error');
        }
    };

    return (
        <div
            className="fixed inset-0 z-70 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
            onClick={handleCloseModal}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-surface-card border-t sm:border border-border-subtle rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200"
            >
                <div className="w-10 h-1 rounded-full bg-border-strong mx-auto -mt-1.5 sm:hidden shrink-0" />

                <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle shrink-0">
                    <div className="min-w-0">
                        <h3 className="headline-md text-on-surface text-base font-bold truncate">
                            {title}
                        </h3>
                        {subtitle && (
                            <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={handleSyncKeywords}
                            disabled={syncKeywordsMutation.isPending || busy}
                            title="Extract auto-tag keywords from past expenses"
                            className="h-8 px-2.5 rounded-full bg-surface-card-subtle hover:bg-surface-container border border-border-subtle text-[10px] font-semibold text-on-surface-variant flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                            <AppIcon
                                name={syncKeywordsMutation.isPending ? 'hourglass_top' : 'auto_awesome'}
                                className="text-[13px] text-primary"
                            />
                            <span>{syncKeywordsMutation.isPending ? 'Syncing' : 'Sync Tags'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleCloseModal}
                            aria-label="Close category picker"
                            className="w-8 h-8 rounded-full bg-surface-card-subtle hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer shrink-0"
                        >
                            <AppIcon name="close" className="text-[18px]" />
                        </button>
                    </div>
                </div>

                {/* Quick Create / Edit Custom Category Form */}
                <form
                    onSubmit={handleSubmitCategory}
                    className={`p-3 rounded-2xl border space-y-2.5 shrink-0 transition-colors ${
                        editingCategory
                            ? 'bg-primary/5 border-primary/40'
                            : 'bg-surface-card-subtle/70 border-border-subtle'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-on-surface-variant truncate">
                            {editingCategory
                                ? `Editing "${editingCategory}"`
                                : 'Create custom category & icon'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] text-on-surface-variant font-mono">
                                {previewPreset?.label || previewIcon}
                            </span>
                            {editingCategory && (
                                <button
                                    type="button"
                                    onClick={resetEditor}
                                    className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                                >
                                    Cancel
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <div
                            className={`w-10 h-10 rounded-xl border border-border-subtle flex items-center justify-center shrink-0 transition-colors ${previewTheme.bgClass} ${previewTheme.textClass}`}
                            title="Selected category icon and theme preview"
                        >
                            <AppIcon name={previewIcon} className="text-[19px]" />
                        </div>
                        <input
                            type="text"
                            value={categoryDraft}
                            onChange={(e) => setCategoryDraft(e.target.value)}
                            placeholder="Category name (e.g. Coffee, Gym)..."
                            maxLength={50}
                            disabled={busy}
                            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-surface-card border border-border-strong text-xs font-medium text-on-surface placeholder:text-on-surface-variant/50 focus:outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/20"
                        />
                        <button
                            type="submit"
                            disabled={busy || categoryDraft.trim().length < 2}
                            className="h-10 px-3.5 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0 transition-[transform,colors] active:scale-95"
                        >
                            <AppIcon
                                name={
                                    addCategoryMutation.isPending ||
                                    updateCategoryMutation.isPending
                                        ? 'hourglass_top'
                                        : editingCategory
                                          ? 'check'
                                          : 'add'
                                }
                                className="text-[16px]"
                            />
                            <span>{editingCategory ? 'Save' : 'Add'}</span>
                        </button>
                    </div>

                    {/* Choose Icon Grid */}
                    <div className="space-y-1.5">
                        <span className="text-[10px] font-medium text-on-surface-variant block">
                            Choose icon:
                        </span>
                        <div className="grid grid-cols-6 gap-1.5 max-h-36 overflow-y-auto overscroll-contain p-1 -mx-1">
                            {CATEGORY_ICON_OPTIONS.map((opt) => {
                                const isIconSelected = previewIcon === opt.icon;
                                const tileBg = isIconSelected ? previewTheme.bgClass : opt.bgClass;
                                const tileText = isIconSelected
                                    ? previewTheme.textClass
                                    : opt.textClass;
                                return (
                                    <button
                                        key={opt.icon}
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                            triggerHaptic('selection');
                                            setPickedIcon(opt.icon);
                                        }}
                                        title={opt.label}
                                        aria-label={`Choose ${opt.label} icon`}
                                        className={`h-9 rounded-xl flex items-center justify-center border transition-[transform,colors,box-shadow] cursor-pointer active:scale-95 ${tileBg} ${tileText} ${
                                            isIconSelected
                                                ? 'border-primary ring-2 ring-primary/40 shadow-xs'
                                                : 'border-border-subtle/70 hover:border-border-strong'
                                        }`}
                                    >
                                        <AppIcon name={opt.icon} className="text-[18px]" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Theme Color Selector */}
                    <div className="space-y-1.5 pt-0.5">
                        <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium text-on-surface-variant">
                                Theme color:
                            </span>
                            <span className="text-[10px] font-mono text-on-surface-variant">
                                {previewTheme.label}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            {CATEGORY_COLOR_THEMES.map((theme) => {
                                const isColorSelected = previewTheme.key === theme.key;
                                return (
                                    <button
                                        key={theme.key}
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                            triggerHaptic('selection');
                                            setPickedColor(theme.key);
                                        }}
                                        title={theme.label}
                                        aria-label={`Choose ${theme.label} theme color`}
                                        className={`w-7 h-7 rounded-full flex items-center justify-center border transition-[transform,colors,box-shadow] cursor-pointer active:scale-90 ${theme.bgClass} ${
                                            isColorSelected
                                                ? 'border-primary ring-2 ring-primary/40 scale-105'
                                                : 'border-border-subtle hover:border-border-strong'
                                        }`}
                                    >
                                        <span
                                            className={`w-3.5 h-3.5 rounded-full ${theme.swatchClass}`}
                                        />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </form>

                {/* Inline Delete Confirmation Banner */}
                {pendingDeleteCategory && (
                    <div className="p-3 rounded-2xl bg-error-container/45 border border-negative/25 flex items-center justify-between gap-3 shrink-0 animate-in fade-in duration-150">
                        <div className="min-w-0">
                            <p className="text-xs font-bold text-negative truncate">
                                Remove &ldquo;{pendingDeleteCategory}&rdquo;?
                            </p>
                            <p className="text-[10px] text-on-error-container/85">
                                Existing expenses using it will move to Uncategorized.
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setPendingDeleteCategory(null)}
                                className="h-8 px-2.5 rounded-lg bg-surface-card border border-border-subtle text-[11px] font-semibold text-on-surface cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleConfirmDelete(pendingDeleteCategory)}
                                className="h-8 px-2.5 rounded-lg bg-negative hover:bg-negative/90 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                                <AppIcon
                                    name={
                                        deleteCategoryMutation.isPending
                                            ? 'hourglass_top'
                                            : 'delete'
                                    }
                                    className="text-[14px]"
                                />
                                <span>Remove</span>
                            </button>
                        </div>
                    </div>
                )}

                {/* Categories List */}
                <div className="overflow-y-auto overscroll-contain flex-1 pr-0.5 space-y-4 pb-safe">
                    {/* Custom User-Created Categories (Editable & Removable) */}
                    {customCategories.length > 0 && (
                        <div className="space-y-1.5">
                            <span className="text-xs font-medium text-on-surface-variant block px-0.5">
                                Custom categories ({customCategories.length})
                            </span>
                            <div className="space-y-1.5">
                                {customCategories.map((cat) => {
                                    const meta = getCategoryMeta(cat);
                                    const learnedCount = getCategoryLearnedKeywords(cat).length;
                                    const isSelected =
                                        Boolean(currentCategory) &&
                                        currentCategory!.trim().toLowerCase() === cat.toLowerCase();
                                    const isBeingEdited =
                                        editingCategory?.toLowerCase() === cat.toLowerCase();

                                    return (
                                        <div
                                            key={cat}
                                            className={`p-2 rounded-xl border flex items-center gap-2 transition-colors ${
                                                isBeingEdited
                                                    ? 'bg-primary/10 border-primary ring-1 ring-primary/30'
                                                    : isSelected
                                                      ? 'bg-primary/10 border-primary/70 text-primary'
                                                      : 'bg-surface-card-subtle/70 border-border-subtle text-on-surface'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => {
                                                    triggerHaptic('selection');
                                                    void onSelectCategory(cat);
                                                }}
                                                className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-55"
                                            >
                                                <span
                                                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                                        isSelected
                                                            ? 'bg-primary text-on-primary'
                                                            : `${meta.bgClass} ${meta.textClass}`
                                                    }`}
                                                >
                                                    <AppIcon name={meta.icon} className="text-[17px]" />
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <span className="text-xs font-semibold truncate block">
                                                        {cat}
                                                    </span>
                                                    <span className="text-[9px] font-mono text-on-surface-variant/80 block leading-tight">
                                                        {learnedCount > 0
                                                            ? `${learnedCount} auto-tags · Custom`
                                                            : 'Custom category'}
                                                    </span>
                                                </div>
                                                {isSelected && (
                                                    <AppIcon
                                                        name="check"
                                                        className="text-[15px] text-primary shrink-0"
                                                    />
                                                )}
                                            </button>

                                            <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-border-subtle">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleStartEdit(cat);
                                                    }}
                                                    title={`Edit ${cat}`}
                                                    aria-label={`Edit ${cat}`}
                                                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer disabled:opacity-45 ${
                                                        isBeingEdited
                                                            ? 'bg-primary text-on-primary'
                                                            : 'text-on-surface-variant hover:bg-surface-card hover:text-on-surface'
                                                    }`}
                                                >
                                                    <AppIcon name="edit" className="text-[15px]" />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        triggerHaptic('warning');
                                                        setPendingDeleteCategory(cat);
                                                    }}
                                                    title={`Remove ${cat}`}
                                                    aria-label={`Remove ${cat}`}
                                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-error-container/50 hover:text-negative transition-colors cursor-pointer disabled:opacity-45"
                                                >
                                                    <AppIcon name="delete" className="text-[15px]" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Built-in Default Categories (Intact / Protected) */}
                    <div className="space-y-1.5">
                        <span className="text-xs font-medium text-on-surface-variant block px-0.5">
                            Default categories
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                            {defaultCategories.map((cat) => {
                                const meta = getCategoryMeta(cat);
                                const learnedCount = getCategoryLearnedKeywords(cat).length;
                                const isSelected =
                                    Boolean(currentCategory) &&
                                    currentCategory!.trim().toLowerCase() === cat.toLowerCase();

                                return (
                                    <button
                                        key={cat}
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                            triggerHaptic('selection');
                                            void onSelectCategory(cat);
                                        }}
                                        title={
                                            learnedCount > 0
                                                ? `${cat} (${learnedCount} auto-tag keywords)`
                                                : cat
                                        }
                                        className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-[transform,colors] cursor-pointer disabled:opacity-55 active:scale-[0.98] ${
                                            isSelected
                                                ? 'bg-primary/10 border-primary ring-1 ring-primary/30 text-primary'
                                                : 'bg-surface-card-subtle/70 hover:bg-surface-card-subtle border-border-subtle text-on-surface'
                                        }`}
                                    >
                                        <span
                                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                                isSelected
                                                    ? 'bg-primary text-on-primary'
                                                    : `${meta.bgClass} ${meta.textClass}`
                                            }`}
                                        >
                                            <AppIcon name={meta.icon} className="text-[17px]" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <span className="text-xs font-semibold truncate block">
                                                {cat}
                                            </span>
                                            {learnedCount > 0 && (
                                                <span className="text-[9px] font-mono text-on-surface-variant/80 block leading-tight">
                                                    {learnedCount} auto-tags
                                                </span>
                                            )}
                                        </div>
                                        {isSelected && (
                                            <AppIcon
                                                name="check"
                                                className="text-[15px] text-primary shrink-0"
                                            />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
