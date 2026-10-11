"use client";

import { useEffect, useRef } from "react";
import { useArcade } from "@/components/arcade";

/* Drives the boot screen, scroll reveals and the 3D PSP for the markup rendered by the home page. */
export function Intro() {
  const arcade = useArcade();
  const ref = useRef(arcade);
  ref.current = arcade;

  useEffect(() => {
    const $ = (id: string) => document.getElementById(id)!;
    const body = document.body;
    const boot = $("boot");
    const fill = $("bootFill");
    const pct = $("bootPct");
    const intro = $("intro");
    const cleanups: (() => void)[] = [];
    const on = (target: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn, opts);
      cleanups.push(() => target.removeEventListener(type, fn, opts));
    };
    let alive = true;

    /* load progress */
    const tasks: Record<string, number> = {};
    let shown = 0;
    let ready = false;
    let started = ref.current.started();
    let raf = 0;
    const total = () => {
      const keys = Object.keys(tasks);
      return keys.length ? keys.reduce((sum, key) => sum + tasks[key], 0) / keys.length : 0;
    };
    const tick = () => {
      const target = ready || (Object.keys(tasks).length && total() >= 1) ? 1 : Math.min(total(), 0.99);
      shown = Math.min(target, shown + Math.max((target - shown) * 0.3, 0.02));
      fill.style.width = `${(shown * 100).toFixed(1)}%`;
      pct.textContent = String(Math.round(shown * 100)).padStart(3, "0");
      if (shown >= 1) boot.classList.add("is-ready");
      if (!started) raf = requestAnimationFrame(tick);
    };
    const readyTimer = setTimeout(() => { ready = true; }, 4000);
    cleanups.push(() => { cancelAnimationFrame(raf); clearTimeout(readyTimer); });

    /* start gate */
    const start = () => {
      if (started || !boot.classList.contains("is-ready")) return;
      started = true;
      ref.current.blip("start");
      ref.current.setMusic(true);
      boot.classList.add("is-off");
      const timer = setTimeout(() => {
        boot.classList.add("is-gone");
        body.classList.remove("is-booting");
        body.classList.add("is-live");
        ref.current.markStarted();
        window.dispatchEvent(new Event("arcades:start"));
      }, 420);
      cleanups.push(() => clearTimeout(timer));
    };
    const onKey = (event: Event) => {
      const e = event as KeyboardEvent;
      if (!started && !e.metaKey && !e.ctrlKey && !e.altKey) start();
    };

    if (started) {
      boot.classList.add("is-ready", "is-gone");
      body.classList.add("is-live");
    } else {
      body.classList.add("is-booting");
      raf = requestAnimationFrame(tick);
      on(boot, "click", start);
      on(window, "keydown", onKey);
    }

    /* header turns solid once the intro has scrolled away */
    const onScroll = () => body.classList.toggle("is-past", window.scrollY > intro.offsetHeight - window.innerHeight * 1.05);
    on(window, "scroll", onScroll, { passive: true });
    onScroll();

    /* scroll reveals */
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
    );
    document.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    cleanups.push(() => io.disconnect());

    /* the PSP */
    const bridge = {
      progress: (key: string, value: number) => { tasks[key] = Math.max(0, Math.min(1, value)); },
      done: () => { ready = true; },
      get started() { return ref.current.started(); },
      blip: (name: string) => ref.current.blip(name),
      toggleMusic: () => ref.current.toggleMusic(),
      toggleInvert: () => ref.current.toggleInvert(),
    };
    import("./psp.js")
      .then(({ mountPSP }) => {
        if (!alive) return;
        const destroy = mountPSP(bridge);
        cleanups.push(destroy);
      })
      .catch((err) => {
        console.error("[intro]", err);
        ready = true;
      });

    return () => {
      alive = false;
      cleanups.forEach((fn) => fn());
      body.classList.remove("is-booting", "is-past");
    };
  }, []);

  return null;
}
