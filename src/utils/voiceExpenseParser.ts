export interface ParsedVoiceExpense {
    amount: number | null;
    description: string;
    category: string | null;
    participants: string[];
    isSplit: boolean;
    rawTranscript: string;
}

/**
 * Normalizes text and extracts expense details from a voice transcript.
 */
export function parseVoiceExpense(
    transcript: string,
    peopleList: string[] = [],
    detectCategoryFn?: (desc: string) => string | null
): ParsedVoiceExpense {
    const raw = transcript.trim();
    if (!raw) {
        return {
            amount: null,
            description: '',
            category: null,
            participants: [],
            isSplit: false,
            rawTranscript: raw,
        };
    }

    let working = raw;

    // 1. Detect if it's explicitly a split
    const isExplicitSplit = /\b(split|divided?|share|shared)\b/i.test(working);

    // 2. Extract Participants (e.g. "with rahul and priya", "between amit, sumit")
    const matchedParticipants: string[] = [];
    for (const person of peopleList) {
        if (!person) continue;
        const nameLower = person.toLowerCase().trim();
        const regex = new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`, 'i');
        if (regex.test(working)) {
            matchedParticipants.push(person);
        }
    }

    // 3. Extract Amount (supporting comma-grouped Indian/international numerals like 1,250.50)
    let extractedAmount: number | null = null;

    const amountPatterns = [
        /(?:(?:paid|spent|cost|bill|amount|total)\s*(?:of)?\s*)?(?:₹|rs\.?|rupees|inr)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
        /(?:paid|spent|cost|for|worth)\s+(?:rs\.?|₹|inr)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees?|inr|bucks|\/-)?/i,
        /([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees?|inr|bucks|\/-)/i,
        /\b([0-9,]+(?:\.[0-9]{1,2})?)\b/,
    ];

    for (const pattern of amountPatterns) {
        const match = working.match(pattern);
        if (match && match[1]) {
            const num = parseFloat(match[1].replace(/,/g, ''));
            if (!isNaN(num) && num > 0) {
                extractedAmount = num;
                working = working.replace(match[0], ' ');
                break;
            }
        }
    }

    // 4. Clean up Description (preserving original casing like "D-Mart")
    for (const person of matchedParticipants) {
        const escaped = person.trim().replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&');
        working = working.replace(
            new RegExp(`(?:with|and|,|between)?\\s*\\b${escaped}\\b`, 'gi'),
            ' '
        );
    }

    working = working
        .replace(/^\s*(?:i|we|just)\b/gi, ' ')
        .replace(
            /\b(paid|spent|give|gave|bought|buy|purchased|add|added|record|recorded|log|logged|ordered|order|split|share|shared|divided)\b/gi,
            ' '
        )
        .replace(/\b(rupees|rupee|rs\.?|inr|bucks)\b/gi, ' ')
        .replace(/\/-/g, ' ')
        .replace(/\b(worth of|worth|for)\b/gi, ' ')
        .replace(/\b(a|an|the|my|our)\b/gi, ' ')
        .replace(/^\s*(?:from|at|on|in|to)\b\s*/gi, '')
        .replace(/\s*(?:from|at|on|in|to)\s*[.?!,]*$/gi, '')
        .replace(/[.?!,]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    let finalDescription = working;
    if (!finalDescription) {
        finalDescription = raw.replace(/[.?!]+$/, '');
    } else {
        finalDescription = finalDescription.charAt(0).toUpperCase() + finalDescription.slice(1);
    }

    // 5. Detect Category
    let resolvedCategory: string | null = null;
    if (detectCategoryFn) {
        resolvedCategory = detectCategoryFn(finalDescription) || detectCategoryFn(raw);
    }

    return {
        amount: extractedAmount,
        description: finalDescription,
        category: resolvedCategory,
        participants: matchedParticipants,
        isSplit: isExplicitSplit || matchedParticipants.length > 0,
        rawTranscript: raw,
    };
}
