import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

export const visuallyHiddenStyle: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/**
 * Defers authenticated media requests until their preview is actually visible.
 * Loading stays enabled after the first intersection to avoid request churn
 * while scrolling around the same message.
 */
export const useDeferredMediaLoad = <T extends HTMLElement>() => {
  const targetRef = useRef<T>(null);
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;

    if (typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setShouldLoad(true);
        observer.disconnect();
      },
      { threshold: 0.01 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return { targetRef, shouldLoad };
};

export const isCancelledMediaRequest = (
  error: unknown,
  signal: AbortSignal
): boolean =>
  signal.aborted ||
  (typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'ERR_CANCELED');
