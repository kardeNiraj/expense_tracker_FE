export interface ReceiptLineItem {
    id: string;
    name: string;
    price: number;
    qty: number;
    claimedBy: string[];
    isTaxOrCharge?: boolean;
}

const HEADER_ANCHOR_PATTERNS = [
    /\b(?:item|tem|items|particulars|description|desc|menu|dish|product)\b.*\b(?:qty|qnty|rate|price|amt|amount|total)\b/i,
    /\b(?:qty|qnty)\b.*\b(?:price|rate|amt|amount)\b/i,
];

const FOOTER_START_PATTERNS = [
    /^(?:sub\s*total|subtotal|total\s*qty|total\s*items|grand\s*total|net\s*total|bill\s*total|total\s*amount|payable|amount\s*payable|round\s*off|rounding|thank\s*you|visit\s*again|not\s*paid|paid\s*by)/i,
    /\b(?:grand\s*total|sub\s*total|total\s*qty)\b/i,
];

const TAX_OR_CHARGE_PATTERNS = [
    /\b(?:cgst|sgst|igst|utgst|gst|vat|tax|service\s*charge|packing\s*charge|delivery\s*charge|round\s*off)\b/i,
];

const METADATA_NOISE_PATTERNS = [
    /^(?:tax\s*invoice|cash\s*memo|bill|invoice|receipt|estimate|kot|table|dine\s*in|take\s*away|delivery|order|token|date|time|gstin|fssai|cin|pan|tin|phone|tel|mob|mobile|email|address|pin\s*code|state|cashier|waiter|server|steward|captain|name|bill\s*no|inv\s*no|sr\.?\s*no|pos|tid|mid|hsn|sac|not\s*paid|thank\s*you|visit\s*again|road|highway|near|opp)\b/i,
    /\b(?:gstin|fssai|bill\s*no|cashier|dine\s*in|invoice\s*no|order\s*no|tel:|mob:|ph:|www\.|@gmail|highway|petrol)/i,
    /^\d{1,2}\s*[/:.-]\s*\d{1,2}(?:\s*[/:.-]\s*\d{2,4})?\s*$/,
    /^\d{1,2}\s*[:.]\s*\d{2}\s*(?:am|pm)?/i,
];

const NOISE_WORD_SET = new Set([
    'ee', 'eee', 'eeee', 're', 'es', 'total', 'sub', 'subtotal', 'qty', 'price', 'amount', 'item', 'paid',
]);

/**
 * Repairs common OCR lookalike errors on trailing decimal prices (e.g. "318.0C" -> "318.00", "¥648.00" -> "648.00").
 */
function normalizeOcrLine(rawLine: string): string {
    return rawLine
        .replace(/\r/g, '')
        .replace(/[|[\]{}]/g, ' ')
        .replace(/[¥₹]/g, '₹')
        // Repair 1-digit decimal followed by OCR letter O/C/D at token end (e.g. 318.0C -> 318.00)
        .replace(/(\d+\.\d)[COoDQ]\b/g, '$10')
        .replace(/(\d+\.)[COoDQ]{2}\b/g, '$100')
        // Remove decorative dots/underscores
        .replace(/\.{3,}|_{2,}|-{3,}|={2,}/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function parseTrailingAmount(str: string): number | null {
    const cleaned = str
        .replace(/₹|rs\.?|inr/gi, ' ')
        .replace(/(\d+\.\d)[COoDQ]\b/g, '$10')
        .trim();
    const m = cleaned.match(/([+-]?\s*[0-9,]+(?:\.[0-9]{1,2})?)\s*(?:\/-)?\s*$/);
    if (!m || !m[1]) return null;
    const val = parseFloat(m[1].replace(/[,\s]/g, ''));
    return !isNaN(val) && val > 0 && val <= 500000 ? Math.round(val * 100) / 100 : null;
}

/**
 * Extracts dish name, quantity, and total line amount from 1-, 2-, or 3-column receipt lines.
 * Supports:
 * - "Veg Manchow 2 159.00 318.00" (Name + Qty + UnitPrice + Amount)
 * - "Paneer Tikka 2 350.00"       (Name + Qty + Amount)
 * - "2 Coke 80.00"                (Qty + Name + Amount)
 * - "Mexican Toast 299.00"        (Name + Amount)
 */
function parseItemLine(line: string): { name: string; price: number; qty: number } | null {
    const cleanLine = line.replace(/\s*[*#]+\s*$/, '').trim();
    if (!cleanLine || cleanLine.length < 3) return null;

    // 1. Try 3-column POS format: <Name> <Qty> <UnitPrice> <Amount>
    const threeColMatch = cleanLine.match(
        /^(.+?)\s+(\d{1,2})\s+(?:₹|rs\.?)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s+(?:₹|rs\.?)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:\/-)?$/i
    );
    if (threeColMatch) {
        const rawName = threeColMatch[1].replace(/[.\-_:,₹]+$/, '').trim();
        const qty = parseInt(threeColMatch[2], 10);
        const unitPrice = parseFloat(threeColMatch[3].replace(/,/g, ''));
        const totalAmt = parseFloat(threeColMatch[4].replace(/,/g, ''));

        if (
            rawName.length >= 2 &&
            /[a-zA-Z]{2,}/.test(rawName) &&
            qty >= 1 &&
            qty <= 50 &&
            unitPrice > 0 &&
            totalAmt > 0 &&
            totalAmt <= 500000
        ) {
            // Cross-check qty * unitPrice against OCR line total when OCR mangles last digit
            const expected = Math.round(qty * unitPrice * 100) / 100;
            const resolvedPrice =
                Math.abs(expected - totalAmt) <= Math.max(2, expected * 0.05) ? expected : totalAmt;
            return {
                name: rawName,
                price: resolvedPrice,
                qty,
            };
        }
    }

    // 2. Try 2-column format: <Name> <Qty> <Amount> (e.g. "Butter Naan 3 180.00")
    const twoColMatch = cleanLine.match(
        /^(.+?)\s+(\d{1,2})\s+(?:₹|rs\.?)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:\/-)?$/i
    );
    if (twoColMatch) {
        const rawName = twoColMatch[1].replace(/[.\-_:,₹]+$/, '').trim();
        const qty = parseInt(twoColMatch[2], 10);
        const totalAmt = parseFloat(twoColMatch[3].replace(/,/g, ''));
        if (
            rawName.length >= 2 &&
            /[a-zA-Z]{2,}/.test(rawName) &&
            qty >= 1 &&
            qty <= 30 &&
            totalAmt > 0 &&
            totalAmt <= 500000
        ) {
            return { name: rawName, price: Math.round(totalAmt * 100) / 100, qty };
        }
    }

    // 3. Standard trailing price format: <Name> <Price>
    const priceMatch = cleanLine.match(/(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:\/-)?\s*$/i);
    if (!priceMatch || !priceMatch[1] || priceMatch.index === undefined) return null;

    const price = parseFloat(priceMatch[1].replace(/,/g, ''));
    if (isNaN(price) || price <= 0 || price > 500000) return null;

    let itemPart = cleanLine.slice(0, priceMatch.index).trim();
    itemPart = itemPart.replace(/[.\-_:,₹]+$/, '').trim();
    itemPart = itemPart.replace(/^\d{1,2}[.)]\s+/, '').trim();
    if (!itemPart || itemPart.length < 2) return null;

    // Extract leading or trailing quantity (e.g., "2 Pizza" or "Pizza x2")
    let qty = 1;
    const leadingQtyMatch = itemPart.match(/^([0-9]{1,2})\s*[xX*]?\s+(.+)$/);
    const trailingQtyMatch = itemPart.match(/^(.+?)\s*[xX*]\s*([0-9]{1,2})$/);

    let cleanName = itemPart;
    if (leadingQtyMatch && leadingQtyMatch[1] && leadingQtyMatch[2]) {
        const q = parseInt(leadingQtyMatch[1], 10);
        if (q > 0 && q <= 50) {
            qty = q;
            cleanName = leadingQtyMatch[2].trim();
        }
    } else if (trailingQtyMatch && trailingQtyMatch[1] && trailingQtyMatch[2]) {
        const q = parseInt(trailingQtyMatch[2], 10);
        if (q > 0 && q <= 50) {
            qty = q;
            cleanName = trailingQtyMatch[1].trim();
        }
    }

    // Require at least one real 2+ letter alphabetic word in item name
    if (!cleanName || cleanName.length < 2 || !/[a-zA-Z]{2,}/.test(cleanName)) {
        return null;
    }

    // Reject code-like tokens (e.g. "AC-11", "GSTIN27...", "1:74")
    const alphaLetters = (cleanName.match(/[a-zA-Z]/g) || []).length;
    if (alphaLetters < 2 || /\d{4,}/.test(cleanName)) {
        return null;
    }

    return {
        name: cleanName,
        price: Math.round(price * 100) / 100,
        qty,
    };
}

/**
 * Detects if an isolated line is a wrapped continuation of the previous dish name (e.g. "Soup", "Toast").
 */
function isContinuationNameLine(line: string): boolean {
    if (!line || line.length < 2 || line.length > 28) return false;
    // Must not contain digits or currency symbols
    if (/[\d₹$%]/.test(line)) return false;
    // Must contain only letters, spaces, &, -, (, )
    if (!/^[a-zA-Z\s&\-()]+$/.test(line)) return false;
    const words = line.toLowerCase().trim().split(/\s+/);
    if (words.length > 4) return false;
    if (words.every((w) => NOISE_WORD_SET.has(w))) return false;
    if (METADATA_NOISE_PATTERNS.some((p) => p.test(line))) return false;
    if (FOOTER_START_PATTERNS.some((p) => p.test(line))) return false;
    return words.some((w) => w.length >= 3);
}

/**
 * Intelligent client-side parser that converts raw receipt text or OCR scans into itemized lines + taxes.
 */
export function parseReceiptText(
    text: string,
    defaultClaimants: string[] = [],
    allMembers: string[] = []
): ReceiptLineItem[] {
    if (!text || !text.trim()) return [];

    const rawLines = text
        .replace(/\r/g, '\n')
        .split('\n')
        .map(normalizeOcrLine)
        .filter((l) => l.length >= 2);

    let sawHeader = false;
    let inFooter = false;
    let headerIdx = -1;

    // Locate explicit table column header if present ("Item Qty Price Amount")
    for (let i = 0; i < rawLines.length; i++) {
        if (HEADER_ANCHOR_PATTERNS.some((pat) => pat.test(rawLines[i]))) {
            sawHeader = true;
            headerIdx = i;
            break;
        }
    }

    const startIdx = sawHeader ? headerIdx + 1 : 0;
    const items: ReceiptLineItem[] = [];
    let taxSum = 0;
    let grandTotal: number | null = null;
    let lastWasItemLine = false;

    for (let i = startIdx; i < rawLines.length; i++) {
        const line = rawLines[i];
        const lower = line.toLowerCase();

        // Check for Grand Total / Net Total anywhere in footer
        if (/\b(?:grand\s*total|net\s*total|bill\s*total|payable)\b/i.test(line)) {
            inFooter = true;
            lastWasItemLine = false;
            const gt = parseTrailingAmount(line);
            if (gt && gt > 0) {
                grandTotal = gt;
            }
            continue;
        }

        // Check for taxes (CGST, SGST, IGST, GST, Service Charge)
        if (TAX_OR_CHARGE_PATTERNS.some((pat) => pat.test(line))) {
            inFooter = true;
            lastWasItemLine = false;
            if (!/\bround\s*off\b/i.test(line)) {
                const taxVal = parseTrailingAmount(line);
                if (taxVal && taxVal > 0 && taxVal < 25000) {
                    taxSum = Math.round((taxSum + taxVal) * 100) / 100;
                }
            }
            continue;
        }

        // Check for Sub Total / Total Qty / footer markers
        if (FOOTER_START_PATTERNS.some((pat) => pat.test(line))) {
            inFooter = true;
            lastWasItemLine = false;
            continue;
        }

        if (inFooter) {
            continue;
        }

        // Skip metadata/header noise lines
        if (METADATA_NOISE_PATTERNS.some((pat) => pat.test(line)) || NOISE_WORD_SET.has(lower)) {
            lastWasItemLine = false;
            continue;
        }

        // Attempt to parse priced item row
        const parsedItem = parseItemLine(line);
        if (parsedItem) {
            const cleanTitle = parsedItem.name.charAt(0).toUpperCase() + parsedItem.name.slice(1);
            items.push({
                id: `item_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
                name: parsedItem.qty > 1 && !/^\d+/.test(cleanTitle) ? cleanTitle : cleanTitle,
                price: parsedItem.price,
                qty: parsedItem.qty,
                claimedBy: [...defaultClaimants],
            });
            lastWasItemLine = true;
            continue;
        }

        // Check if this line is a wrapped continuation of the previous item name (e.g. "Soup", "Toast")
        if (lastWasItemLine && items.length > 0 && isContinuationNameLine(line)) {
            const prev = items[items.length - 1];
            const suffix = line.trim();
            prev.name = `${prev.name} ${suffix.charAt(0).toUpperCase() + suffix.slice(1)}`;
            // Stay true in case name wrapped over 2 continuation lines
            continue;
        }

        lastWasItemLine = false;
    }

    // If taxes / rounding bring Grand Total above item subtotal, add a clean "Taxes & Charges" line
    const itemsSum = Math.round(items.reduce((s, it) => s + it.price, 0) * 100) / 100;
    if (items.length > 0) {
        let extraCharge = 0;
        if (grandTotal && grandTotal > itemsSum && grandTotal - itemsSum <= Math.max(50, itemsSum * 0.4)) {
            extraCharge = Math.round((grandTotal - itemsSum) * 100) / 100;
        } else if (taxSum > 0 && taxSum <= itemsSum * 0.4) {
            extraCharge = taxSum;
        }

        if (extraCharge >= 0.5) {
            const taxClaimants = allMembers.length > 0 ? [...allMembers] : [...defaultClaimants];
            items.push({
                id: `tax_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                name: 'Taxes & GST Charges',
                price: extraCharge,
                qty: 1,
                claimedBy: taxClaimants,
                isTaxOrCharge: true,
            });
        }
    }

    return items;
}

/**
 * Enhances a receipt image (gentle contrast boost + optimal width) for crisp OCR accuracy without blowing out thin digits.
 */
export async function preprocessReceiptImage(dataUrl: string): Promise<string> {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const maxDim = 2000;
                const minWidth = 1100;
                let width = img.naturalWidth || img.width || 1200;
                let height = img.naturalHeight || img.height || 1600;

                if (width < minWidth && width > 0) {
                    const upscale = Math.min(2.0, minWidth / width);
                    width = Math.round(width * upscale);
                    height = Math.round(height * upscale);
                } else if (Math.max(width, height) > maxDim) {
                    const ratio = maxDim / Math.max(width, height);
                    width = Math.round(width * ratio);
                    height = Math.round(height * ratio);
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(dataUrl);
                    return;
                }

                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                const imgData = ctx.getImageData(0, 0, width, height);
                const data = imgData.data;

                // Gentle grayscale + 1.25x contrast stretch so thin digits remain crisp
                for (let i = 0; i < data.length; i += 4) {
                    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                    const contrasted = Math.min(255, Math.max(0, (lum - 128) * 1.25 + 130));
                    data[i] = contrasted;
                    data[i + 1] = contrasted;
                    data[i + 2] = contrasted;
                }

                ctx.putImageData(imgData, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            } catch {
                resolve(dataUrl);
            }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
}

/**
 * Calculates the exact penny-perfect share for each claimant across all line items.
 * Distributes fractional paisa remainders to claimants so the sum of shares precisely equals the total bill.
 */
export function calculateReceiptShares(
    items: ReceiptLineItem[],
    people: string[]
): {
    totalBill: number;
    perPersonShares: Record<string, number>;
    unclaimedTotal: number;
} {
    const rawShares: Record<string, number> = {};
    for (const p of people) {
        rawShares[p] = 0;
    }

    let totalBill = 0;
    let unclaimedTotal = 0;

    for (const item of items) {
        totalBill += item.price;
        if (!item.claimedBy || item.claimedBy.length === 0) {
            unclaimedTotal += item.price;
            continue;
        }

        const sharePerClaimant = item.price / item.claimedBy.length;
        for (const person of item.claimedBy) {
            rawShares[person] = (rawShares[person] || 0) + sharePerClaimant;
        }
    }

    const roundedBill = Math.round(totalBill * 100) / 100;
    const roundedUnclaimed = Math.round(unclaimedTotal * 100) / 100;
    const targetClaimedTotal = Math.round((roundedBill - roundedUnclaimed) * 100) / 100;

    const perPersonShares: Record<string, number> = {};
    for (const p of people) {
        perPersonShares[p] = 0;
    }

    const participantsWithShare = people.filter((p) => (rawShares[p] || 0) > 0);
    let distributedSum = 0;

    participantsWithShare.forEach((person, idx) => {
        if (idx === participantsWithShare.length - 1) {
            // Last claimant absorbs fractional cent remainder so sum strictly equals targetClaimedTotal
            perPersonShares[person] = Math.max(0, Math.round((targetClaimedTotal - distributedSum) * 100) / 100);
        } else {
            const rounded = Math.round((rawShares[person] || 0) * 100) / 100;
            perPersonShares[person] = rounded;
            distributedSum += rounded;
        }
    });

    return {
        totalBill: roundedBill,
        perPersonShares,
        unclaimedTotal: roundedUnclaimed,
    };
}
