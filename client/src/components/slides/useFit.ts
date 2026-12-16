import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Web fonts change text height once, when they arrive. */
let fontsReady = false;
function useFontsReady() {
  const [ready, setReady] = useState(fontsReady);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    document.fonts?.ready.then(() => {
      fontsReady = true;
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [ready]);
  return ready;
}

/**
 * Makes a slide fit its screen. A slide whose content is taller than the
 * screen would be a scroll area inside the feed's scroll area, and swipes
 * would land in the wrong one. So a slide that does not fit is drawn again one
 * step tighter, before the browser paints it:
 *   0 as designed   1 tighter   2 long parts move into a panel
 * Only if level 2 is still too tall (very small screens) does it scroll.
 */
export function useFit(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const [level, setLevel] = useState(0);
  const fonts = useFontsReady();
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && level < 2 && el.scrollHeight > el.clientHeight + 2) setLevel(level + 1);
  }, [level, key, fonts]);
  return { ref, level };
}
