import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { DrawingSize } from './drawingFrame.ts';

/** The size of an element, before it is painted and whenever it changes. */
export function useSize(): readonly [RefObject<HTMLDivElement | null>, DrawingSize | null] {
  const element = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<DrawingSize | null>(null);
  useLayoutEffect(() => {
    const measured = element.current;
    if (!measured) return;
    const measure = () => setSize({ width: measured.clientWidth, height: measured.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(measured);
    return () => observer.disconnect();
  }, []);
  return [element, size];
}
