import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { useBodyScrollLock } from '../../utils/scrollLock';
import { useOfflineSync } from '../../utils/useOfflineSync';
import { formatAmountInCurrency } from '../../utils/currencyUtils';
import { parseVoiceExpense, type ParsedVoiceExpense } from '../../utils/voiceExpenseParser';

// Cross-browser SpeechRecognition types
interface SpeechRecognitionErrorEvent extends Event {
    error: string;
    message?: string;
}

interface SpeechRecognitionEvent extends Event {
    resultIndex: number;
    results: {
        length: number;
        item: (index: number) => {
            isFinal: boolean;
            length: number;
            item: (index: number) => { transcript: string; confidence: number };
        };
        [index: number]: {
            isFinal: boolean;
            [index: number]: { transcript: string; confidence: number };
        };
    };
}

interface ISpeechRecognition extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onerror: ((this: ISpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
    onend: ((this: ISpeechRecognition, ev: Event) => void) | null;
    onresult: ((this: ISpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
}

interface SpeechRecognitionConstructor {
    new (): ISpeechRecognition;
}

export interface VoiceExpenseButtonProps {
    people: string[];
    detectCategory: (desc: string) => string | null;
    onExpenseParsed: (parsed: ParsedVoiceExpense) => void;
    onToast: (msg: string, icon?: string) => void;
    currencyCode?: string;
    autoStart?: boolean;
    onAutoStartConsumed?: () => void;
}

export const VoiceExpenseButton: React.FC<VoiceExpenseButtonProps> = ({
    people,
    detectCategory,
    onExpenseParsed,
    onToast,
    currencyCode = 'INR',
    autoStart,
    onAutoStartConsumed,
}) => {
    const { isOnline } = useOfflineSync();
    const [isListening, setIsListening] = useState(false);
    const [interimText, setInterimText] = useState('');
    const [isSupported] = useState(() => {
        if (typeof window === 'undefined') return false;
        const win = window as unknown as {
            SpeechRecognition?: SpeechRecognitionConstructor;
            webkitSpeechRecognition?: SpeechRecognitionConstructor;
        };
        return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    });
    const [showFallbackModal, setShowFallbackModal] = useState(false);
    useBodyScrollLock(showFallbackModal);
    const [fallbackText, setFallbackText] = useState('');

    const recognitionRef = useRef<ISpeechRecognition | null>(null);
    const finalizedRef = useRef(false);
    const latestTranscriptRef = useRef('');
    const stopSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hadErrorRef = useRef(false);
    const suppressNoSpeechModalRef = useRef(false);
    const isListeningRef = useRef(false);

    useEffect(() => {
        isListeningRef.current = isListening;
    }, [isListening]);

    // Always point to latest props/callbacks inside SpeechRecognition event handlers
    const propsRef = useRef({
        people,
        detectCategory,
        onExpenseParsed,
        onToast,
        currencyCode,
        onAutoStartConsumed,
    });
    useEffect(() => {
        propsRef.current = {
            people,
            detectCategory,
            onExpenseParsed,
            onToast,
            currencyCode,
            onAutoStartConsumed,
        };
    }, [people, detectCategory, onExpenseParsed, onToast, currencyCode, onAutoStartConsumed]);

    const finalizeTranscript = useCallback((text: string) => {
        const clean = text.trim();
        if (finalizedRef.current || !clean) return;
        finalizedRef.current = true;
        const {
            people: p,
            detectCategory: dc,
            onExpenseParsed: cb,
            onToast: toast,
            currencyCode: curr,
        } = propsRef.current;
        const parsed = parseVoiceExpense(clean, p, dc);
        cb(parsed);
        triggerHaptic('success');
        if (parsed.amount) {
            toast(
                `Voice filled: ${formatAmountInCurrency(parsed.amount, curr)} for "${parsed.description}"${
                    parsed.category ? ` (${parsed.category})` : ''
                }`,
                'record_voice_over'
            );
        } else {
            toast(`Voice filled: "${parsed.description}" (enter amount if needed)`, 'record_voice_over');
        }
        latestTranscriptRef.current = '';
        setInterimText('');
    }, []);

    const clearStopTimer = () => {
        if (stopSafetyTimerRef.current) {
            clearTimeout(stopSafetyTimerRef.current);
            stopSafetyTimerRef.current = null;
        }
    };

    useEffect(() => {
        const SpeechRec =
            (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor }).SpeechRecognition ||
            (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructor }).webkitSpeechRecognition;

        if (!SpeechRec) {
            return;
        }

        try {
            const rec = new SpeechRec();
            rec.continuous = false;
            rec.interimResults = true;
            const userLang = navigator.language || 'en-IN';
            rec.lang = userLang.startsWith('en') ? userLang : 'en-IN';

            rec.onresult = (event: SpeechRecognitionEvent) => {
                // Always accumulate full results from index 0 so earlier words aren't dropped
                const parts: string[] = [];
                let allFinal = true;
                for (let i = 0; i < event.results.length; i++) {
                    const res = event.results[i];
                    if (res && res[0]?.transcript) {
                        parts.push(res[0].transcript.trim());
                    }
                    if (!res?.isFinal) {
                        allFinal = false;
                    }
                }
                const combined = parts.join(' ').trim();
                if (combined) {
                    latestTranscriptRef.current = combined;
                    setInterimText(combined);
                }
                if (allFinal && combined) {
                    clearStopTimer();
                    try {
                        recognitionRef.current?.stop();
                    } catch {
                        // Ignore
                    }
                    setIsListening(false);
                    finalizeTranscript(combined);
                }
            };

            rec.onend = () => {
                clearStopTimer();
                setIsListening(false);
                const captured = latestTranscriptRef.current.trim();
                const suppress = suppressNoSpeechModalRef.current;
                suppressNoSpeechModalRef.current = false;

                if (captured && !finalizedRef.current) {
                    finalizeTranscript(captured);
                } else if (!captured && !hadErrorRef.current && !finalizedRef.current && !suppress) {
                    // Browser speech stopped cleanly with 0 recognized words — offer Smart Phrase input
                    propsRef.current.onToast('No speech heard — try speaking again or type your phrase.', 'mic_off');
                    setShowFallbackModal(true);
                }
            };

            rec.onerror = (event: SpeechRecognitionErrorEvent) => {
                clearStopTimer();
                hadErrorRef.current = true;
                setIsListening(false);
                const captured = latestTranscriptRef.current.trim();
                if (captured && !finalizedRef.current) {
                    finalizeTranscript(captured);
                    return;
                }

                if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                    propsRef.current.onToast('Microphone access denied. Type the phrase instead!', 'mic_off');
                    setShowFallbackModal(true);
                } else if (event.error === 'network') {
                    propsRef.current.onToast('Speech service unreachable — type your expense phrase below!', 'wifi_off');
                    setShowFallbackModal(true);
                } else if (event.error === 'no-speech') {
                    propsRef.current.onToast('No speech detected. Tap to speak closer or type it in!', 'mic_off');
                    setShowFallbackModal(true);
                } else if (event.error !== 'aborted') {
                    propsRef.current.onToast(`Voice input (${event.error}) — type your phrase below.`, 'info');
                    setShowFallbackModal(true);
                }
            };

            recognitionRef.current = rec;
        } catch {
            recognitionRef.current = null;
        }

        return () => {
            clearStopTimer();
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.abort();
                } catch {
                    // Ignore cleanup abort error
                }
            }
        };
    }, [finalizeTranscript]);

    // Abort active listening cleanly if network drops mid-utterance
    useEffect(() => {
        if (!isOnline && isListeningRef.current && recognitionRef.current) {
            clearStopTimer();
            suppressNoSpeechModalRef.current = true;
            hadErrorRef.current = true;
            try {
                recognitionRef.current.abort();
            } catch {
                // Ignore
            }
            propsRef.current.onToast('Internet disconnected — voice input stopped.', 'cloud_off');
        }
    }, [isOnline]);

    const startListening = useCallback(() => {
        if (!isOnline) {
            propsRef.current.onToast('Voice input requires an active internet connection. Use Type Phrase instead!', 'cloud_off');
            return;
        }
        if (!isSupported || !recognitionRef.current) {
            setShowFallbackModal(true);
            return;
        }

        triggerHaptic('medium');
        finalizedRef.current = false;
        hadErrorRef.current = false;
        suppressNoSpeechModalRef.current = false;
        latestTranscriptRef.current = '';
        setInterimText('');

        try {
            recognitionRef.current.start();
            setIsListening(true);
        } catch {
            // In case an active session hadn't fully settled, abort first then restart
            try {
                suppressNoSpeechModalRef.current = true;
                recognitionRef.current.abort();
                setTimeout(() => {
                    suppressNoSpeechModalRef.current = false;
                    try {
                        recognitionRef.current?.start();
                        setIsListening(true);
                    } catch {
                        setIsListening(false);
                        setShowFallbackModal(true);
                    }
                }, 140);
            } catch {
                suppressNoSpeechModalRef.current = false;
                setIsListening(false);
                setShowFallbackModal(true);
            }
        }
    }, [isOnline, isSupported]);

    const stopListening = () => {
        triggerHaptic('light');
        // Ask browser to flush final audio buffer & emit final onresult -> onend
        try {
            recognitionRef.current?.stop();
        } catch {
            // Fall through to safety timeout
        }

        // Safety timer: some mobile WebViews fail to fire onend promptly after stop()
        clearStopTimer();
        stopSafetyTimerRef.current = setTimeout(() => {
            suppressNoSpeechModalRef.current = true;
            try {
                recognitionRef.current?.abort();
            } catch {
                // Ignore
            }
            setIsListening(false);
            const captured = latestTranscriptRef.current.trim();
            if (captured && !finalizedRef.current) {
                finalizeTranscript(captured);
            } else if (!finalizedRef.current) {
                setShowFallbackModal(true);
            }
        }, 550);
    };

    const handleToggleListening = () => {
        if (isListening) {
            stopListening();
        } else {
            startListening();
        }
    };

    const handleApplyFallback = (e: React.FormEvent) => {
        e.preventDefault();
        if (!fallbackText.trim()) {
            onToast('Please enter an expense phrase', 'warning');
            return;
        }
        finalizedRef.current = false;
        finalizeTranscript(fallbackText.trim());
        setFallbackText('');
        setShowFallbackModal(false);
    };

    // Handle auto-start trigger when launched via long-press quick option
    useEffect(() => {
        if (!autoStart || isListeningRef.current) return;
        const timer = setTimeout(() => {
            if (isOnline && !isListeningRef.current) {
                startListening();
            } else if (!isOnline) {
                propsRef.current.onToast('Voice Log is unavailable offline. Type phrase instead!', 'cloud_off');
            }
            propsRef.current.onAutoStartConsumed?.();
        }, 50);
        return () => clearTimeout(timer);
    }, [autoStart, isOnline, startListening]);

    return (
        <div className="relative inline-flex items-center gap-1">
            <button
                type="button"
                onClick={handleToggleListening}
                disabled={!isOnline && !isListening}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors shadow-xs ${
                    !isOnline && !isListening
                        ? 'bg-surface-container text-on-surface-variant border border-outline-variant/30 opacity-50 cursor-not-allowed'
                        : isListening
                          ? 'bg-error text-on-error ring-2 ring-error/30 cursor-pointer active:scale-95'
                          : 'bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20 cursor-pointer active:scale-95'
                }`}
                title={
                    !isOnline && !isListening
                        ? 'Voice Log requires internet connection'
                        : isListening
                          ? 'Tap to finish voice input'
                          : 'Speak expense to auto-fill'
                }
            >
                <AppIcon
                    name={!isOnline && !isListening ? 'cloud_off' : isListening ? 'close' : 'mic'}
                    className="text-[16px]"
                />
                <span>{!isOnline && !isListening ? 'Offline' : isListening ? 'Stop & Fill' : 'Voice Log'}</span>
            </button>

            <button
                type="button"
                onClick={() => {
                    triggerHaptic('light');
                    if (isListening) {
                        clearStopTimer();
                        hadErrorRef.current = true;
                        try {
                            recognitionRef.current?.abort();
                        } catch {
                            // Ignore
                        }
                        setIsListening(false);
                    }
                    setFallbackText(latestTranscriptRef.current || '');
                    setShowFallbackModal(true);
                }}
                className="w-7 h-7 rounded-full bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-on-surface-variant hover:text-primary flex items-center justify-center cursor-pointer transition-colors"
                title="Type phrase instead of speaking"
                aria-label="Type expense phrase"
            >
                <AppIcon name="edit" className="text-[14px]" />
            </button>

            {/* Live speech preview overlay bubble */}
            {isListening && (
                <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 bottom-20 sm:bottom-10 z-50 sm:w-72 p-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xl text-xs text-on-surface font-medium animate-card-soft">
                    <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-error">
                            <span className="w-2 h-2 rounded-full bg-error" />
                            <span>Listening</span>
                        </div>
                        <span className="text-[10px] text-on-surface-variant">Tap Stop &amp; Fill when done</span>
                    </div>
                    <p className="italic text-on-surface-variant line-clamp-2">
                        {interimText
                            ? `"${interimText}"`
                            : 'Say e.g. "Perfume from D-Mart for 250 rupees"'}
                    </p>
                </div>
            )}

            {/* Quick Text Smart-Fill Fallback Modal */}
            {showFallbackModal && (
                <div
                    className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
                    onClick={() => setShowFallbackModal(false)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-4 shadow-2xl space-y-3"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                                    <AppIcon name="mic" className="text-[17px]" />
                                </div>
                                <h3 className="text-sm font-bold text-on-surface font-headline">
                                    Smart Fill by Phrase
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowFallbackModal(false)}
                                className="w-7 h-7 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[16px]" />
                            </button>
                        </div>

                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Type or dictate a natural phrase (or use your mobile keyboard&apos;s mic!) to auto-fill amount, category, and split members:
                        </p>

                        <form onSubmit={handleApplyFallback} className="space-y-3">
                            <input
                                type="text"
                                autoFocus
                                value={fallbackText}
                                onChange={(e) => setFallbackText(e.target.value)}
                                placeholder='e.g. "Perfume from D-Mart for 250 rupees"'
                                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                            />
                            <div className="flex items-center justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowFallbackModal(false)}
                                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-xs hover:bg-primary-container cursor-pointer"
                                >
                                    Auto-Fill Form
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default VoiceExpenseButton;
