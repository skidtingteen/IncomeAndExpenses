// Money helpers. Amounts are stored as baht with at most 2 decimals; all
// summation is done in integer satang so 0.1 + 0.2 style drift cannot occur.
export const MAX_AMOUNT = 1_000_000_000; // 1 billion baht — far above any real entry

export function toSatang(baht) {
  return Math.round((Number(baht) + Number.EPSILON) * 100);
}

// Parse text from an <input type="number">. Returns baht (2dp) or null if unusable.
export function parseAmountInput(text) {
  if (typeof text === 'string' && text.trim() === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  return toSatang(n) / 100;
}
