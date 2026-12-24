/**
 * Safe mathematical expression evaluator tailored for bill/split/discount amounts.
 * Zero eval() / Function(): uses a strict tokenizer + recursive-descent parser.
 *
 * Supports +, -, *, /, parentheses, decimals, and retail percentage math:
 * - "1250 - 15%"  -> 1062.5 (15% discount off 1250)
 * - "1000 + 18%"  -> 1180   (18% GST/tax on 1000)
 * - "500 * 10%"   -> 50     (10% of 500)
 * - "1200 + 300 - 10%" -> 1350
 */

type Token =
    | { type: 'num'; value: number; isPercent?: boolean }
    | { type: 'op'; value: '+' | '-' | '*' | '/' }
    | { type: 'paren'; value: '(' | ')' };

export function sanitizeExpressionInput(raw: string): string {
    return raw
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/−/g, '-')
        .replace(/[^0-9.+\-*/()% ]/g, '');
}

export function hasMathExpression(raw: string): boolean {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return false;
    // Any operator, percent sign, or parenthesis triggers expression mode
    return /[+\-*/×÷%()]/.test(trimmed);
}

function tokenize(expr: string): Token[] | null {
    const normalized = sanitizeExpressionInput(expr).replace(/\s+/g, '');
    if (!normalized) return null;

    const tokens: Token[] = [];
    let i = 0;

    while (i < normalized.length) {
        const ch = normalized[i];

        if ((ch >= '0' && ch <= '9') || ch === '.') {
            let numStr = '';
            let dotCount = 0;
            while (
                i < normalized.length &&
                ((normalized[i] >= '0' && normalized[i] <= '9') || normalized[i] === '.')
            ) {
                if (normalized[i] === '.') dotCount += 1;
                if (dotCount > 1) return null;
                numStr += normalized[i];
                i += 1;
            }
            const parsed = Number(numStr);
            if (!Number.isFinite(parsed)) return null;

            let isPercent = false;
            if (i < normalized.length && normalized[i] === '%') {
                isPercent = true;
                i += 1;
            }
            tokens.push({ type: 'num', value: parsed, isPercent });
            continue;
        }

        if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
            tokens.push({ type: 'op', value: ch });
            i += 1;
            continue;
        }

        if (ch === '(' || ch === ')') {
            tokens.push({ type: 'paren', value: ch });
            i += 1;
            continue;
        }

        // Trailing standalone '%' not preceded by a number
        return null;
    }

    return tokens;
}

interface ExprResult {
    value: number;
    isPercent?: boolean;
}

export function evaluateAmountExpression(raw: string): number | null {
    const tokens = tokenize(raw);
    if (!tokens || tokens.length === 0) return null;

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parsePrimary = (): ExprResult | null => {
        const tok = peek();
        if (!tok) return null;

        if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
            consume();
            const operand = parsePrimary();
            if (!operand) return null;
            return {
                value: tok.value === '-' ? -operand.value : operand.value,
                isPercent: operand.isPercent,
            };
        }

        if (tok.type === 'paren' && tok.value === '(') {
            consume();
            const inner = parseAddSub();
            const close = consume();
            if (!inner || !close || close.type !== 'paren' || close.value !== ')') {
                return null;
            }
            return { value: inner.value };
        }

        if (tok.type === 'num') {
            consume();
            return { value: tok.value, isPercent: tok.isPercent };
        }

        return null;
    };

    const parseMulDiv = (): ExprResult | null => {
        let left = parsePrimary();
        if (!left) return null;

        if (left.isPercent) {
            left = { value: left.value / 100 };
        }

        while (true) {
            const tok = peek();
            if (!tok || tok.type !== 'op' || (tok.value !== '*' && tok.value !== '/')) {
                break;
            }
            consume();
            const right = parsePrimary();
            if (!right) return null;
            const rightVal = right.isPercent ? right.value / 100 : right.value;
            if (tok.value === '*') {
                left = { value: left.value * rightVal };
            } else {
                if (rightVal === 0) return null;
                left = { value: left.value / rightVal };
            }
        }
        return left;
    };

    const parseAddSub = (): ExprResult | null => {
        let left: ExprResult | null = parseMulDiv();
        if (!left) return null;

        while (true) {
            const tok = peek();
            if (!tok || tok.type !== 'op' || (tok.value !== '+' && tok.value !== '-')) {
                break;
            }
            consume();

            // Check if right-hand side is an additive percentage term like `- 15%` or `+ 18%`
            const nextPrimary = peek();
            if (nextPrimary && nextPrimary.type === 'num' && nextPrimary.isPercent) {
                const afterPct = tokens[pos + 1];
                const isStandaloneTerm =
                    !afterPct || afterPct.type !== 'op' || (afterPct.value !== '*' && afterPct.value !== '/');
                if (isStandaloneTerm) {
                    consume();
                    const pctDelta: number = left.value * (nextPrimary.value / 100);
                    left = {
                        value: tok.value === '+' ? left.value + pctDelta : left.value - pctDelta,
                    };
                    continue;
                }
            }

            const right = parseMulDiv();
            if (!right) return null;
            left = {
                value: tok.value === '+' ? left.value + right.value : left.value - right.value,
            };
        }

        return left;
    };

    const result = parseAddSub();
    if (!result || pos !== tokens.length) return null;
    if (!Number.isFinite(result.value)) return null;

    const rounded = Math.round(result.value * 100) / 100;
    if (rounded < 0 || rounded > 999_999_999) return null;
    return rounded;
}

export function formatCalcNumber(num: number): string {
    const rounded = Math.round(num * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
