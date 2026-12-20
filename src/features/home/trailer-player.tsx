"use client";

import { flushSync } from "react-dom";
import { useRef, useState } from "react";
import { tr, type Locale } from "@/lib/i18n";

const cover = "/media/optimized/trailer-cover-v1.webp";
const trailer = "/media/trailer.mp4";
const mobileTrailer = "/media/optimized/trailer-mobile-v2.mp4";

export function TrailerPlayer({ locale }: { locale: Locale }) {
  const [source, setSource] = useState<string>();
  const player = useRef<HTMLVideoElement>(null);
  const title = tr(locale, "Trailer do The Last Teacher", "The Last Teacher trailer");
  const play = tr(locale, "Reproduzir trailer", "Play trailer");
  if (source)
    return (
      <video ref={player} src={source} poster={cover} aria-label={title} controls playsInline>
        {tr(
          locale,
          "Seu navegador não consegue reproduzir o trailer.",
          "Your browser cannot play the trailer.",
        )}
      </video>
    );
  return (
    <>
      <button
        className="trailer-preview"
        type="button"
        onClick={() => {
          const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
            .connection;
          const compact = window.matchMedia("(max-width: 780px)").matches || connection?.saveData;
          flushSync(() => setSource(compact ? mobileTrailer : trailer));
          player.current?.focus({ preventScroll: true });
          void player.current?.play().catch(() => {});
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} width={640} height={480} alt="" loading="lazy" decoding="async" />
        <span className="button primary">{play}</span>
      </button>
      <noscript>
        <a href={mobileTrailer}>{play}</a>
      </noscript>
    </>
  );
}
