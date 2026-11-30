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

    let working = raw.toLowerCase();

    // 1. Detect if it's explicitly a split
    const isExplicitSplit = /\b(split|divided?|share|shared)\b/i.test(working);

    // 2. Extract Participants (e.g. "with rahul and priya", "between amit, sumit")
    const matchedParticipants: string[] = [];
    for (const person of peopleList) {
        if (!person) continue;
        const nameLower = person.toLowerCase().trim();
        // check word boundary for person name
        const regex = new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (regex.test(working)) {
            matchedParticipants.push(person);
        }
    }

    // 3. Extract Amount
    let extractedAmount: number | null = null;

    // Pattern A: "paid 450 rupees", "spent 1200", "for 350 rs", "₹500"
    const amountPatterns = [
        /(?:(?:paid|spent|cost|bill|amount|total)\s*(?:of)?\s*)?(?:₹|rs\.?|rupees|inr)\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
        /(?:paid|spent|cost|for)\s+([0-9]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees|inr|bucks|\/-)?/i,
        /([0-9]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees|inr|bucks|\/-)/i,
        /\b([0-9]+(?:\.[0-9]{1,2})?)\b/,
    ];

    for (const pattern of amountPatterns) {
        const match = working.match(pattern);
        if (match && match[1]) {
            const num = parseFloat(match[1]);
            if (!isNaN(num) && num > 0) {
                extractedAmount = num;
                // Remove the matched amount phrase from working text
                working = working.replace(match[0], ' ');
                break;
            }
        }
    }

    // 4. Clean up Description
    // Remove participant mentions if preceded by "with" or "and"
    for (const person of matchedParticipants) {
        const nameLower = person.toLowerCase().trim();
        working = working.replace(new RegExp(`(?:with|and|,|between)?\\s*\\b${nameLower}\\b`, 'gi'), ' ');
    }

    // Remove common voice filler prefixes & suffixes
    working = working
        .replace(/\b(paid|spent|give|gave|bought|buy|purchased|add|record|log|split|share|shared)\b/gi, ' ')
        .replace(/\b(rupees|rupee|rs|inr|bucks|\/-)\b/gi, ' ')
        .replace(/\b(for|on|at|in|worth of|worth|to)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    // If description became empty, fallback to raw or generic
    let finalDescription = working;
    if (!finalDescription) {
        finalDescription = raw;
    } else {
        // Capitalize first letter of description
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
