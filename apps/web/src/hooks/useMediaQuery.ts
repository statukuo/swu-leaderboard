import { useEffect, useState } from 'react';

/** Phone-sized screens; matches the small-screen breakpoint in the styles. */
export const SMALL_SCREEN = '(max-width: 560px)';

/** Below this width the header navigation moves into the slide-in menu (see Layout.less). */
export const COLLAPSED_NAV = '(max-width: 720px)';

/** Whether a CSS media query matches, updated when it changes (e.g. on rotation or resize). */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);

  return matches;
}
