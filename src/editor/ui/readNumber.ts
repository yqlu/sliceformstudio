/**
 * What someone typed, with a point or a comma before the decimals. null if it isn't a number, and also for 1,000: that
 * can mean a thousand or one.
 */
export function readNumber(text: string): number | null {
  const plain = text.replace(/\s|(°|px|mm|×)$/g, '').replace('−', '-');
  const isNumber = /^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(plain);
  const isUnclear = /^[+-]?[1-9]\d{0,2},\d{3}$/.test(plain);
  return isNumber && !isUnclear ? Number(plain.replace(',', '.')) : null;
}
