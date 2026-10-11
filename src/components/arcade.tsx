"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const MUSIC_VOL = 0.18;

type Blip = "press" | "move" | "back" | "start" | "coin";

const BLIPS: Record<Blip, [number, number][]> = {
  press: [[660, 0.05], [990, 0.06]],
  move: [[440, 0.04], [660, 0.05]],
  back: [[660, 0.04], [440, 0.05]],
  start: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.16]],
  coin: [[988, 0.06], [1319, 0.22]],
};

export type Arcade = {
  music: boolean;
  invert: boolean;
  setMusic: (on: boolean) => void;
  toggleMusic: () => void;
  toggleInvert: () => void;
  blip: (name?: string) => void;
  /** true once PRESS START has been hit in this tab */
  started: () => boolean;
  markStarted: () => void;
};

const ArcadeContext = createContext<Arcade | null>(null);

export function useArcade() {
  const value = useContext(ArcadeContext);
  if (!value) throw new Error("useArcade must be used inside <ArcadeProvider>");
  return value;
}

/* Lives in the root layout, so the music keeps playing across page changes. */
export function ArcadeProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const actx = useRef<AudioContext | null>(null);
  const fade = useRef<ReturnType<typeof setInterval>>(undefined);
  const startedRef = useRef(false);
  const [music, setMusicState] = useState(false);
  const [invert, setInvert] = useState(false);

  const blip = useCallback((name?: string) => {
    if (!actx.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      actx.current = new AC();
    }
    const ctx = actx.current;
    if (ctx.state === "suspended") void ctx.resume();
    let t = ctx.currentTime;
    for (const [freq, dur] of BLIPS[(name as Blip) ?? "press"] ?? BLIPS.press) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur * 0.85;
    }
  }, []);

  const setMusic = useCallback((on: boolean) => {
    const el = audio.current;
    if (!el) return;
    clearInterval(fade.current);
    if (!on) {
      el.pause();
      setMusicState(false);
      return;
    }
    el.volume = 0;
    setMusicState(true);
    el.play().then(
      () => {
        fade.current = setInterval(() => {
          el.volume = Math.min(MUSIC_VOL, el.volume + 0.02);
          if (el.volume >= MUSIC_VOL || el.paused) clearInterval(fade.current);
        }, 60);
      },
      () => setMusicState(false),
    );
  }, []);

  const toggleMusic = useCallback(() => setMusic(audio.current?.paused ?? true), [setMusic]);

  const toggleInvert = useCallback(() => {
    setInvert(document.documentElement.classList.toggle("is-invert"));
  }, []);

  useEffect(() => () => clearInterval(fade.current), []);

  const value = useMemo<Arcade>(
    () => ({
      music,
      invert,
      setMusic,
      toggleMusic,
      toggleInvert,
      blip,
      started: () => startedRef.current,
      markStarted: () => {
        startedRef.current = true;
        document.documentElement.classList.add("is-started");
      },
    }),
    [music, invert, setMusic, toggleMusic, toggleInvert, blip],
  );

  return (
    <ArcadeContext.Provider value={value}>
      {children}
      <audio ref={audio} src="/assets/audio/theme.mp3" loop preload="auto" />
    </ArcadeContext.Provider>
  );
}
