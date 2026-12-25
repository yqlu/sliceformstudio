import { useEffect, useState } from 'react';

/** ms. Longer than the pause between two keys. */
const PAUSE = 500;

/**
 * The value once it stays the same for a moment, for what would only distract someone who is still typing. The function
 * is for values that nobody typed. They need no waiting.
 */
export function useSettled<T>(value: T): readonly [settled: T, settle: (value: T) => void] {
  const [settled, settle] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => settle(value), PAUSE);
    return () => clearTimeout(timer);
  }, [value]);
  return [settled, settle];
}
