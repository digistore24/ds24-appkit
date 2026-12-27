// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

"use client";

// Something from another website, shown inside a page of this app: a video, a
// booking calendar, a map, a form.
//
//   <Embed src="https://www.youtube-nocookie.com/embed/…" title="Welcome" />
//   <Embed src="https://calendly.com/you/30min" title="Book a call" height={700} />
//
// 🚨 **Nothing is contacted before the visitor says yes.** A bare <iframe> calls
// the other company the moment the page loads and hands it the visitor's address,
// which needs consent first (§ 25 TDDDG, docs/compliance.md). So the frame comes
// into existence only after the click, and there is deliberately no prop to skip
// it. `node run.mjs ux-check` refuses an <iframe> written by hand.
//
// The address also has to be allowed once for the whole app, or the browser
// leaves the space empty: `node run.mjs embed allow youtube` (docs/embeds.md).
import { useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Figure } from "@/components/ui/figure";
import { PROVIDERS, embedTarget, providerFor } from "@/lib/embeds/providers.mjs";
import { cn } from "@/lib/utils";

export interface EmbedProps {
  /** The full https address of the embed, or a path of this app. */
  src: string;
  /** What it is, for somebody who cannot see it. */
  title: string;
  /** A picture of your OWN. A preview fetched from the provider is already contact. */
  poster?: string;
  /** Pixels. Without it the space has the shape of a video, 16:9. */
  height?: number;
  /** Device features to lend it, e.g. "camera; microphone". Needs the same in config/embeds.json. */
  allow?: string;
  className?: string;
}

export function Embed({ src, title, poster, height, allow, className }: EmbedProps) {
  const t = useTranslations("embeds");
  const target = embedTarget(src);
  // The address that was agreed to, not a bare yes: another `src` asks again.
  const [agreed, setAgreed] = useState<string | null>(null);

  const shape = cn("w-full overflow-hidden rounded-md", !height && "aspect-video", className);
  const style = height ? { height } : undefined;

  if (target === null) return null;
  if (target !== "own" && agreed !== target.origin) {
    const provider = providerFor(target.origin);
    const name = provider ? PROVIDERS[provider].label : target.host;
    return (
      <div className={cn("relative bg-muted", shape)} style={style}>
        {poster && (
          <Figure decorative src={poster} width={1280} height={720} className="size-full object-cover opacity-30" />
        )}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
          <p className="font-medium">{title}</p>
          <p className="max-w-md text-sm">{t("consentBody", { name })}</p>
          <Button onClick={() => setAgreed(target.origin)}>{t("consentAction", { name })}</Button>
        </div>
      </div>
    );
  }

  return <iframe src={src} title={title} allow={allow} allowFullScreen className={shape} style={style} />;
}
