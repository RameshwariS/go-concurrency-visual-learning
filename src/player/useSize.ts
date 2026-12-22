import { useLayoutEffect, useRef, useState } from "react";

/** Measures an element. Falls back to the given size until the browser has laid it out. */
export function useSize<T extends Element>(width: number, height: number) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width, height, measured: false });
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width) setSize((s) => (s.measured && s.width === width && s.height === height ? s : { width, height, measured: true }));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
