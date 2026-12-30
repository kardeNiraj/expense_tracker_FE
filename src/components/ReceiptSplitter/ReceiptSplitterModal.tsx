import React, { useState, useMemo, useRef, useEffect } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { formatAmountInCurrency, getCurrencyMeta, normalizeCurrency } from '../../utils/currencyUtils';
import {
    parseReceiptText,
    preprocessReceiptImage,
    calculateReceiptShares,
    type ReceiptLineItem,
} from '../../utils/receiptParser';

export interface AppliedReceiptSplit {
    totalAmount: number;
    description: string;
    customShares: Record<string, number>;
    participants: string[];
}

export interface ReceiptSplitterModalProps {
    isOpen: boolean;
    onClose: () => void;
    people: string[];
    activePerson: string;
    currencyCode?: string;
    onApplySplit: (data: AppliedReceiptSplit) => void;
    onToast: (msg: string, icon?: string) => void;
}

export const ReceiptSplitterModal: React.FC<ReceiptSplitterModalProps> = (props) => {
    useBodyScrollLock(props.isOpen);
    if (!props.isOpen) return null;
    return <ReceiptSplitterModalContent {...props} />;
};

const ReceiptSplitterModalContent: React.FC<ReceiptSplitterModalProps> = ({
    onClose,
    people,
    activePerson,
    currencyCode = 'INR',
    onApplySplit,
    onToast,
}) => {
    const resolvedCurrency = normalizeCurrency(currencyCode, 'INR');
    const currencyMeta = getCurrencyMeta(resolvedCurrency);
    const fmt = (val: number) => formatAmountInCurrency(val, resolvedCurrency);
    const { isOnline } = useOfflineSync();
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [rawText, setRawText] = useState('');
    const [showTextInput, setShowTextInput] = useState(false);
    const [items, setItems] = useState<ReceiptLineItem[]>([]);

    // Client-side OCR progress state
    const [isScanningOcr, setIsScanningOcr] = useState(false);
    const [ocrProgress, setOcrProgress] = useState(0);
    const [ocrStatus, setOcrStatus] = useState('');
    const ocrRunIdRef = useRef(0);
    const ocrWorkerRef = useRef<{ terminate: () => Promise<unknown> } | null>(null);

    // Live Camera Viewfinder State
    const [isCameraActive, setIsCameraActive] = useState(false);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);

    // Quick add manual item
    const [newItemName, setNewItemName] = useState('');
    const [newItemPrice, setNewItemPrice] = useState('');

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const cameraInputRef = useRef<HTMLInputElement | null>(null);

    // Calculate per-person shares
    const { totalBill, perPersonShares, unclaimedTotal } = useMemo(
        () => calculateReceiptShares(items, people),
        [items, people]
    );

    const stopLiveCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        setIsCameraActive(false);
    };

    const cancelActiveOcr = () => {
        ocrRunIdRef.current += 1;
        setIsScanningOcr(false);
        setOcrProgress(0);
        setOcrStatus('');
        if (ocrWorkerRef.current) {
            const worker = ocrWorkerRef.current;
            ocrWorkerRef.current = null;
            void worker.terminate().catch(() => {});
        }
    };

    const resetModalState = () => {
        stopLiveCamera();
        cancelActiveOcr();
        setImagePreview(null);
        setRawText('');
        setShowTextInput(false);
        setItems([]);
        setNewItemName('');
        setNewItemPrice('');
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (cameraInputRef.current) cameraInputRef.current.value = '';
    };

    const handleClose = () => {
        resetModalState();
        onClose();
    };

    const runReceiptOcr = async (dataUrl: string) => {
        cancelActiveOcr();
        if (!isOnline) {
            setShowTextInput(true);
            onToast('Offline — paste receipt text or add items manually.', 'cloud_off');
            return;
        }
        const currentRunId = ocrRunIdRef.current;
        setIsScanningOcr(true);
        setOcrProgress(8);
        setOcrStatus('Enhancing receipt image...');

        try {
            const enhancedDataUrl = await preprocessReceiptImage(dataUrl);
            if (ocrRunIdRef.current !== currentRunId) return;

            setOcrProgress(18);
            setOcrStatus('Loading OCR engine...');

            const { createWorker, PSM } = await import('tesseract.js');
            if (ocrRunIdRef.current !== currentRunId) return;

            const worker = await createWorker('eng', 1, {
                logger: (m: { status?: string; progress?: number }) => {
                    if (ocrRunIdRef.current !== currentRunId) return;
                    if (m.status === 'recognizing text' && typeof m.progress === 'number') {
                        const pct = Math.min(98, Math.max(25, Math.round(25 + m.progress * 73)));
                        setOcrProgress(pct);
                        setOcrStatus('Reading receipt items...');
                    } else if (m.status) {
                        setOcrStatus('Preparing language model...');
                    }
                },
            });

            if (ocrRunIdRef.current !== currentRunId) {
                await worker.terminate().catch(() => {});
                return;
            }
            ocrWorkerRef.current = worker;

            await worker.setParameters({
                tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
                preserve_interword_spaces: '1',
            });

            const result = await worker.recognize(enhancedDataUrl);
            if (ocrWorkerRef.current === worker) {
                ocrWorkerRef.current = null;
            }
            await worker.terminate().catch(() => {});

            if (ocrRunIdRef.current !== currentRunId) return;

            const extractedText = (result?.data?.text || '').trim();
            setIsScanningOcr(false);
            setOcrProgress(100);
            setOcrStatus('');

            if (!extractedText) {
                setShowTextInput(true);
                onToast('Could not read clear text from photo. Paste text or add items manually.', 'info');
                return;
            }

            setRawText(extractedText);
            const parsed = parseReceiptText(extractedText, [activePerson], people);

            if (parsed.length > 0) {
                setItems((prev) => [...prev, ...parsed]);
                triggerHaptic('success');
                onToast(
                    `Extracted ${parsed.length} ${parsed.length === 1 ? 'item' : 'items'} from receipt! Tap names to split.`,
                    'check_circle'
                );
            } else {
                setShowTextInput(true);
                onToast('Text scanned! Edit lines below or add item prices manually.', 'info');
            }
        } catch {
            if (ocrRunIdRef.current !== currentRunId) return;
            setIsScanningOcr(false);
            setOcrProgress(0);
            setOcrStatus('');
            setShowTextInput(true);
            onToast('Auto-OCR needs internet on first scan — paste text or add items manually.', 'warning');
        }
    };

    const startLiveCamera = async () => {
        triggerHaptic('light');
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            cameraInputRef.current?.click();
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                },
            });
            streamRef.current = stream;
            setIsCameraActive(true);
        } catch {
            // Permission denied or camera unavailable — fallback to native camera input
            cameraInputRef.current?.click();
        }
    };

    const capturePhotoFromStream = () => {
        triggerHaptic('medium');
        if (!videoRef.current) return;
        const video = videoRef.current;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
            setImagePreview(dataUrl);
            stopLiveCamera();
            void runReceiptOcr(dataUrl);
            return;
        }
        stopLiveCamera();
    };

    useEffect(() => {
        if (isCameraActive && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [isCameraActive]);

    useEffect(() => {
        return () => {
            ocrRunIdRef.current += 1;
            if (streamRef.current) {
                streamRef.current.getTracks().forEach((t) => t.stop());
            }
            if (ocrWorkerRef.current) {
                void ocrWorkerRef.current.terminate().catch(() => {});
            }
        };
    }, []);

    const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        triggerHaptic('light');
        const reader = new FileReader();
        reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            if (dataUrl) {
                setImagePreview(dataUrl);
                void runReceiptOcr(dataUrl);
            }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleParseText = () => {
        triggerHaptic('medium');
        if (!rawText.trim()) {
            onToast('Please enter or paste receipt text', 'warning');
            return;
        }

        const parsed = parseReceiptText(rawText, [activePerson], people);
        if (parsed.length === 0) {
            onToast('Could not find priced lines (e.g. "Pizza 350"). Try adding items manually.', 'warning');
            return;
        }

        setItems((prev) => [...prev, ...parsed]);
        setShowTextInput(false);
        setRawText('');
        onToast(`Extracted ${parsed.length} items from text!`, 'check_circle');
    };

    const handleAddItemManual = (e: React.FormEvent) => {
        e.preventDefault();
        const price = parseFloat(newItemPrice);
        if (!newItemName.trim() || isNaN(price) || price <= 0) {
            onToast('Enter a valid item name and price', 'warning');
            return;
        }

        triggerHaptic('light');
        const item: ReceiptLineItem = {
            id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: newItemName.trim(),
            price,
            qty: 1,
            claimedBy: [activePerson],
        };

        setItems((prev) => [...prev, item]);
        setNewItemName('');
        setNewItemPrice('');
    };

    const handleDeleteItem = (id: string) => {
        triggerHaptic('light');
        setItems((prev) => prev.filter((it) => it.id !== id));
    };

    const handleToggleClaimant = (itemId: string, person: string) => {
        triggerHaptic('selection');
        setItems((prev) =>
            prev.map((item) => {
                if (item.id !== itemId) return item;
                const exists = item.claimedBy.includes(person);
                const nextClaimed = exists
                    ? item.claimedBy.filter((p) => p !== person)
                    : [...item.claimedBy, person];
                return { ...item, claimedBy: nextClaimed };
            })
        );
    };

    const handleClaimAll = (itemId: string) => {
        triggerHaptic('selection');
        setItems((prev) =>
            prev.map((item) => {
                if (item.id !== itemId) return item;
                const isAllClaimed = item.claimedBy.length === people.length;
                return { ...item, claimedBy: isAllClaimed ? [activePerson] : [...people] };
            })
        );
    };

    const handleSplitUnclaimedEqually = () => {
        triggerHaptic('light');
        setItems((prev) =>
            prev.map((item) =>
                item.claimedBy.length === 0 ? { ...item, claimedBy: [...people] } : item
            )
        );
        onToast('Unclaimed items split equally among all members', 'check_circle');
    };

    const handleApply = () => {
        if (items.length === 0) {
            onToast('Please add at least one line item', 'warning');
            return;
        }

        if (totalBill <= 0) {
            onToast('Total bill must be greater than 0', 'warning');
            return;
        }

        if (unclaimedTotal > 0) {
            onToast(
                `Please claim remaining ${fmt(unclaimedTotal)} or tap "Split equally"`,
                'warning'
            );
            return;
        }

        // Gather participating members with share > 0
        const activeParticipants = people.filter((p) => (perPersonShares[p] || 0) > 0);
        if (activeParticipants.length === 0) {
            onToast('Please claim items for at least one member', 'warning');
            return;
        }

        triggerHaptic('success');

        // Build item description summary
        const topItems = items.slice(0, 3).map((it) => it.name).join(', ');
        const extraCount = items.length - 3;
        const description = extraCount > 0
            ? `Receipt: ${topItems} & ${extraCount} more`
            : `Receipt: ${topItems || 'Bill'}`;

        onApplySplit({
            totalAmount: totalBill,
            description,
            customShares: perPersonShares,
            participants: activeParticipants,
        });

        onToast(`Receipt split of ${fmt(totalBill)} applied to group split!`, 'check_circle');
        handleClose();
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            data-no-pull-refresh="true"
            className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
            onClick={handleClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-card-enter"
            >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/20 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <AppIcon name="receipt_long" className="text-[18px]" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm font-bold text-on-surface font-headline leading-tight truncate">
                                Bill &amp; Receipt Item Splitter
                            </h3>
                            <p className="text-[11px] text-on-surface-variant truncate">
                                Snap a bill to auto-extract items &amp; assign to members
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer text-on-surface-variant transition-colors shrink-0"
                        aria-label="Close modal"
                    >
                        <AppIcon name="close" className="text-[18px]" />
                    </button>
                </div>

                {/* Full-Screen Live Camera Viewfinder Overlay (uncropped WYSIWYG framing) */}
                {isCameraActive && (
                    <div className="fixed inset-0 z-80 bg-black flex flex-col pt-safe pb-safe">
                        <div className="flex items-center justify-between px-4 py-3 shrink-0 bg-black/80 border-b border-white/10">
                            <span className="text-[12px] font-bold text-white bg-white/10 px-3 py-1 rounded-full">
                                Align full receipt inside frame
                            </span>
                            <button
                                type="button"
                                onClick={stopLiveCamera}
                                className="w-8 h-8 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-white/25 transition-colors"
                                title="Close camera"
                            >
                                <AppIcon name="close" className="text-[17px]" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden">
                            <video
                                ref={videoRef}
                                autoPlay
                                playsInline
                                muted
                                className="w-full h-full object-contain"
                            />
                        </div>

                        <div className="px-5 py-4 shrink-0 bg-black/85 border-t border-white/10 flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={stopLiveCamera}
                                className="px-3.5 py-2 rounded-xl bg-white/10 text-white text-[12px] font-bold hover:bg-white/20 transition-colors cursor-pointer"
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                onClick={capturePhotoFromStream}
                                className="w-16 h-16 rounded-full border-4 border-white bg-primary text-white flex items-center justify-center shadow-lg active:scale-90 transition-transform cursor-pointer"
                                title="Capture & scan receipt"
                            >
                                <AppIcon name="photo_camera" className="text-[24px]" />
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    stopLiveCamera();
                                    cameraInputRef.current?.click();
                                }}
                                className="px-3 py-2 rounded-xl bg-white/10 text-white text-[11px] font-bold hover:bg-white/20 transition-colors flex items-center gap-1.5 cursor-pointer"
                                title="Use device native camera app"
                            >
                                <AppIcon name="smartphone" className="text-[15px]" />
                                <span>Phone Cam</span>
                            </button>
                        </div>
                    </div>
                )}

                {/* Modal Scrollable Body */}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden min-w-0 p-4 space-y-3.5 overscroll-contain">
                    {/* Capture / Upload Bar */}
                    {!isOnline && (
                        <div className="p-2.5 rounded-xl bg-surface-container border border-outline-variant/30 flex items-center gap-2 text-[11px] text-on-surface-variant">
                            <AppIcon name="cloud_off" className="text-[16px] text-error shrink-0" />
                            <span>Receipt photo OCR is disabled offline. You can still paste text or add dishes manually below.</span>
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-2 w-full min-w-0">
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleImageSelect}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={startLiveCamera}
                            disabled={isScanningOcr || !isOnline}
                            className="h-10 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed min-w-0"
                            title={!isOnline ? 'Requires internet connection' : 'Snap and scan receipt'}
                        >
                            <AppIcon name={!isOnline ? 'cloud_off' : 'photo_camera'} className="text-[18px] text-primary shrink-0" />
                            <span className="truncate">{!isOnline ? 'OCR Offline' : 'Snap & Scan'}</span>
                        </button>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageSelect}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isScanningOcr || !isOnline}
                            className="h-10 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed min-w-0"
                            title={!isOnline ? 'Requires internet connection' : 'Upload bill image'}
                        >
                            <AppIcon name={!isOnline ? 'cloud_off' : 'add_photo_alternate'} className="text-[18px] text-secondary shrink-0" />
                            <span className="truncate">{!isOnline ? 'OCR Offline' : 'Upload Bill'}</span>
                        </button>
                    </div>

                    {/* Live OCR Progress Card */}
                    {isScanningOcr && (
                        <div className="p-3 rounded-2xl bg-primary/8 border border-primary/25 space-y-2 animate-in fade-in duration-150">
                            <div className="flex items-center justify-between text-xs font-semibold text-primary">
                                <span className="flex items-center gap-2 min-w-0">
                                    <AppIcon name="progress_activity" className="text-[16px] animate-spin shrink-0" />
                                    <span className="truncate">{ocrStatus || 'Scanning receipt...'}</span>
                                </span>
                                <span className="font-mono text-[11px] font-bold shrink-0">{ocrProgress}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-primary/15 overflow-hidden">
                                <div
                                    className="h-full bg-primary rounded-full transition-[width] duration-200"
                                    style={{ width: `${ocrProgress}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {/* Receipt Image Thumbnail (if attached) */}
                    {imagePreview && (
                        <div className="relative rounded-2xl overflow-hidden border border-outline-variant/30 max-h-60 bg-surface-container-low flex items-center justify-center">
                            <img
                                src={imagePreview}
                                alt="Receipt preview"
                                className="object-contain max-h-60 w-full"
                            />
                            <div className="absolute top-2 right-2 flex items-center gap-1.5">
                                {!isScanningOcr && isOnline && (
                                    <button
                                        type="button"
                                        onClick={() => void runReceiptOcr(imagePreview)}
                                        className="h-7 px-2.5 rounded-full bg-black/65 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer hover:bg-black/85 transition-colors backdrop-blur-xs"
                                        title="Re-run OCR text extraction"
                                    >
                                        <AppIcon name="autorenew" className="text-[14px]" />
                                        <span>Re-scan</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        cancelActiveOcr();
                                        setImagePreview(null);
                                    }}
                                    className="w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer hover:bg-black/85 transition-colors backdrop-blur-xs"
                                    title="Remove photo"
                                    aria-label="Remove photo"
                                >
                                    <AppIcon name="close" className="text-[15px]" />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Text / OCR Paste Toggle */}
                    <div className="w-full min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <button
                                type="button"
                                onClick={() => setShowTextInput((prev) => !prev)}
                                className="text-xs font-semibold text-primary flex items-center gap-1 cursor-pointer hover:underline min-w-0"
                            >
                                <AppIcon name={showTextInput ? 'expand_less' : 'receipt'} className="text-[16px] shrink-0" />
                                <span className="truncate">
                                    {showTextInput ? 'Hide receipt text box' : 'Paste / Edit extracted text'}
                                </span>
                            </button>
                            {items.length > 0 && (
                                <span className="text-[11px] font-mono font-bold text-on-surface-variant shrink-0">
                                    {items.length} {items.length === 1 ? 'item' : 'items'}
                                </span>
                            )}
                        </div>

                        {showTextInput && (
                            <div className="w-full max-w-full min-w-0 overflow-hidden space-y-2.5 p-3 rounded-2xl bg-surface-container-low border border-outline-variant/30 animate-in fade-in duration-150">
                                <textarea
                                    value={rawText}
                                    onChange={(e) => setRawText(e.target.value)}
                                    placeholder={'Paste receipt lines or inspect OCR output...\ne.g.\nPaneer Butter Masala 450\n3 Butter Naan 180\nCold Drink 60'}
                                    rows={4}
                                    className="block w-full max-w-full min-w-0 box-border p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono leading-relaxed focus:outline-none focus:border-primary text-on-surface resize-y whitespace-pre-wrap break-words"
                                />
                                <button
                                    type="button"
                                    onClick={handleParseText}
                                    className="w-full h-9 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:bg-primary-container transition-colors active:scale-[0.99]"
                                >
                                    Extract Items from Text
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Manual Add Line Item Form (w-0 min-w-0 prevents mobile 16px input overflow) */}
                    <form onSubmit={handleAddItemManual} className="flex items-center gap-2 w-full min-w-0">
                        <input
                            type="text"
                            value={newItemName}
                            onChange={(e) => setNewItemName(e.target.value)}
                            placeholder="Add item (e.g. Pizza)"
                            className="flex-1 w-0 min-w-0 h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                        />
                        <div className="relative w-24 shrink-0">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-on-surface-variant">
                                {currencyMeta.symbol}
                            </span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={newItemPrice}
                                onChange={(e) => setNewItemPrice(e.target.value)}
                                placeholder="350"
                                className="w-full min-w-0 h-10 pl-6 pr-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono font-bold focus:outline-none focus:border-primary text-on-surface"
                            />
                        </div>
                        <button
                            type="submit"
                            className="h-10 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold shrink-0 cursor-pointer active:scale-95 transition-transform"
                        >
                            + Add
                        </button>
                    </form>

                    {/* List of Line Items with Claimant Chips */}
                    <div className="space-y-2.5 w-full min-w-0">
                        {items.length === 0 ? (
                            <div className="p-5 rounded-2xl bg-surface-container-low text-center text-xs text-on-surface-variant border border-dashed border-outline-variant/40 space-y-1">
                                <p className="font-semibold text-on-surface">
                                    {isScanningOcr ? 'Scanning receipt photo...' : 'No line items added yet.'}
                                </p>
                                <p className="text-[11px] leading-relaxed">
                                    Snap or upload a receipt to auto-extract items, paste text, or add dishes manually above.
                                </p>
                            </div>
                        ) : (
                            items.map((item, idx) => {
                                const claimantsCount = item.claimedBy.length;
                                const perPersonPrice = claimantsCount > 0
                                    ? Math.round((item.price / claimantsCount) * 100) / 100
                                    : item.price;
                                const isAllClaimed = item.claimedBy.length === people.length;

                                return (
                                    <div
                                        key={item.id}
                                        className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-2.5 shadow-2xs"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="w-5 h-5 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                                                    {idx + 1}
                                                </span>
                                                <h4 className="font-bold text-xs text-on-surface leading-snug break-words min-w-0">
                                                    {item.name}
                                                </h4>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="font-mono font-bold text-xs text-primary">
                                                    {fmt(item.price)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteItem(item.id)}
                                                    className="w-6 h-6 rounded-full hover:bg-error/10 text-error flex items-center justify-center cursor-pointer transition-colors"
                                                    title="Delete item"
                                                >
                                                    <AppIcon name="delete" className="text-[14px]" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Claimant Selector Chips */}
                                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                            <button
                                                type="button"
                                                onClick={() => handleClaimAll(item.id)}
                                                className={`h-7 px-2.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                                    isAllClaimed
                                                        ? 'bg-secondary text-on-secondary border-secondary'
                                                        : 'bg-surface-container-lowest hover:bg-surface-container border-outline-variant/30 text-on-surface-variant'
                                                }`}
                                            >
                                                Split All
                                            </button>
                                            {people.map((person) => {
                                                const isClaimed = item.claimedBy.includes(person);
                                                return (
                                                    <button
                                                        key={person}
                                                        type="button"
                                                        onClick={() => handleToggleClaimant(item.id, person)}
                                                        className={`h-7 px-2 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                                                            isClaimed
                                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                                : 'bg-surface-container-lowest hover:bg-surface-container border-outline-variant/30 text-on-surface-variant'
                                                        }`}
                                                    >
                                                        <span
                                                            className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 ${
                                                                isClaimed
                                                                    ? 'bg-on-primary/20 text-on-primary'
                                                                    : 'bg-surface-container-high text-on-surface'
                                                            }`}
                                                        >
                                                            {person.charAt(0).toUpperCase()}
                                                        </span>
                                                        <span className="truncate max-w-[80px]">{person}</span>
                                                        {isClaimed && (
                                                            <AppIcon name="check" className="text-[12px]" />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {/* Cost attribution footer for this item */}
                                        <div className="text-[10px] font-mono text-on-surface-variant flex items-center justify-between pt-1.5 border-t border-outline-variant/15">
                                            <span>
                                                {claimantsCount === 0 ? (
                                                    <span className="text-amber-600 font-semibold">
                                                        Unclaimed — tap members above
                                                    </span>
                                                ) : (
                                                    <span>
                                                        Claimed by {claimantsCount} {claimantsCount === 1 ? 'member' : 'members'}
                                                    </span>
                                                )}
                                            </span>
                                            {claimantsCount > 0 && (
                                                <span className="font-bold text-on-surface">
                                                    {fmt(perPersonPrice)} / person
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Modal Sticky Bottom Summary & Apply Bar */}
                <div className="p-3.5 sm:p-4 bg-surface-container-lowest border-t border-outline-variant/20 space-y-2.5 shrink-0 pb-safe">
                    <div className="flex items-center justify-between">
                        <div>
                            <span className="text-xs font-medium text-on-surface-variant block">
                                Calculated total
                            </span>
                            <span className="text-lg font-mono font-bold text-on-surface">
                                {fmt(totalBill)}
                            </span>
                        </div>
                        {unclaimedTotal > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-full">
                                    {fmt(unclaimedTotal)} unclaimed
                                </span>
                                <button
                                    type="button"
                                    onClick={handleSplitUnclaimedEqually}
                                    className="text-[10px] font-bold text-primary hover:underline bg-primary/10 px-2 py-0.5 rounded-full cursor-pointer transition-colors"
                                    title="Assign all unclaimed items equally to all members"
                                >
                                    Split equally
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Per-Person Allocation Pills */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                        {people.map((person) => {
                            const share = perPersonShares[person] || 0;
                            return (
                                <div
                                    key={person}
                                    className={`px-2.5 py-1 rounded-xl border text-[10px] font-mono shrink-0 flex items-center gap-1.5 ${
                                        share > 0
                                            ? 'bg-primary/10 border-primary/25 text-primary font-bold'
                                            : 'bg-surface-container-low border-outline-variant/20 text-on-surface-variant opacity-60'
                                    }`}
                                >
                                    <span>{person}:</span>
                                    <span>{fmt(share)}</span>
                                </div>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={handleApply}
                        disabled={items.length === 0}
                        className="w-full h-11 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.99] transition-transform shadow-xs"
                    >
                        <AppIcon name="call_split" className="text-[17px]" />
                        <span>Apply to Group Split ({fmt(totalBill)})</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
