"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import { defaultCopy, heroSrc, type Slide } from "@/lib/hero";
import { Art } from "./art";
import s from "./hero-poster.module.css";

export function HeroPoster() {
  const [slides, set] = useState<Slide[]>([]),
    [index, select] = useState(0),
    [paused, pause] = useState(false),
    [hover, hold] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    pause(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    fetch("/api/hero", { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (r.ok) set((await r.json()).slides ?? []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const count = slides.length;
  const current = count ? index % count : 0;
  useEffect(() => {
    if (count < 2 || hover || paused) return;
    const timer = setTimeout(() => select((current + 1) % count), 5500);
    return () => clearTimeout(timer);
  }, [current, count, hover, paused]);

  const slide = slides[current];
  const { title, description, buttonText, buttonHref } = {
    ...defaultCopy,
    ...slide,
  };
  const [first, ...rest] = title.split("\n");
  const poster = slide && (
    <img
      key={slide.id}
      src={heroSrc(slide.id)}
      alt={slide.alt || "پوستر " + (current + 1).toLocaleString("fa-IR")}
      onError={() => set((list) => list.filter((item) => item.id !== slide.id))}
    />
  );
  function go(next: number) {
    select((next + count) % count);
    pause(true);
  }
  return (
    <section
      className="splash"
      aria-label="پوسترهای صفحه اصلی"
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) pause(true);
      }}
    >
      <div className="heroText">
        <h1>
          {first}
          {rest.length > 0 && (
            <>
              <br />
              <em>{rest.join("\n")}</em>
            </>
          )}
        </h1>
        {description && <p>{description}</p>}
        {buttonText && buttonHref && (
          <a className="action" href={buttonHref}>
            {buttonText}
            <ArrowLeft size={20} />
          </a>
        )}
      </div>
      {!slide ? (
        <Art hero slug="hero" />
      ) : (
        <div className={s.slider}>
          {slide.href ? (
            <a href={slide.href} className="heroPoster">
              {poster}
            </a>
          ) : (
            <div className="heroPoster">{poster}</div>
          )}
          {count > 1 && (
            <div className={s.controls}>
              <button aria-label="پوستر قبلی" onClick={() => go(current - 1)}>
                <ChevronRight size={20} />
              </button>
              {slides.map((item, i) => (
                <button
                  key={item.id}
                  className={s.dot}
                  aria-label={"نمایش پوستر " + (i + 1).toLocaleString("fa-IR")}
                  aria-current={current === i ? "true" : undefined}
                  onClick={() => go(i)}
                />
              ))}
              <button aria-label="پوستر بعدی" onClick={() => go(current + 1)}>
                <ChevronLeft size={20} />
              </button>
              <button
                aria-label={paused ? "پخش خودکار" : "توقف پخش"}
                onClick={() => pause(!paused)}
              >
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
