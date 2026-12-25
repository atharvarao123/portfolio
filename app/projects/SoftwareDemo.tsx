"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import styles from "./demos.module.css";

const Chip8 = lazy(() => import("./Chip8"));

export type DemoProps = { visible: boolean; reducedMotion: boolean };

export default function SoftwareDemo() {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const element = host.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let onscreen = false;
    function sync() {
      setVisible(onscreen && !document.hidden);
      setReducedMotion(motion.matches);
    }
    const preload = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setLoaded(true);
      preload.disconnect();
    }, { rootMargin: "240px 0px" });
    const playback = new IntersectionObserver(([entry]) => {
      onscreen = entry.isIntersecting;
      sync();
    });
    preload.observe(element);
    playback.observe(element);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      preload.disconnect();
      playback.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <div ref={host} className={styles.stage}>
      {loaded && (
        <Suspense fallback={null}>
          <Chip8 visible={visible} reducedMotion={reducedMotion} />
        </Suspense>
      )}
    </div>
  );
}
