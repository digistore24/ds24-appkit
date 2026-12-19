// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

"use client";

// Says on the page what the browser refused to load. DEV only (app/layout.tsx).
//
// A blocked embed is an empty rectangle: no error, no text, and the reason sits
// in a console the person building this app has never opened. So the page says
// which address it was and the sentence that gets it allowed.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { PROVIDERS, providerFor } from "@/lib/embeds/providers.mjs";

/** The host of a refused address, or null for what is not a foreign address. */
function foreignOrigin(uri: string): string | null {
  try {
    const { origin, protocol } = new URL(uri);
    return protocol.startsWith("http") && origin !== window.location.origin ? origin : null;
  } catch {
    return null;
  }
}

export function BlockedNotice() {
  const t = useTranslations("embeds");
  const [origins, setOrigins] = useState<string[]>([]);

  useEffect(() => {
    const add = (uri: string) => {
      const origin = foreignOrigin(uri);
      if (origin) setOrigins((known) => (known.includes(origin) ? known : [...known, origin]));
    };
    const onViolation = (event: SecurityPolicyViolationEvent) => add(event.blockedURI);
    document.addEventListener("securitypolicyviolation", onViolation);

    // What was refused while the page was still loading came before this effect.
    // Chromium hands those over afterwards; elsewhere the log still has them.
    type Observer = { observe(): void; disconnect(): void };
    type Make = new (
      callback: (reports: { body?: { blockedURL?: string } | null }[]) => void,
      options: { types: string[]; buffered: boolean },
    ) => Observer;
    const Reporting = (window as unknown as { ReportingObserver?: Make }).ReportingObserver;
    const observer = Reporting
      ? new Reporting((reports) => reports.forEach((r) => add(r.body?.blockedURL ?? "")), {
          types: ["csp-violation"],
          buffered: true,
        })
      : null;
    observer?.observe();

    return () => {
      document.removeEventListener("securitypolicyviolation", onViolation);
      observer?.disconnect();
    };
  }, []);

  if (origins.length === 0) return null;
  const names = origins.map((origin) => {
    const provider = providerFor(origin);
    return provider ? PROVIDERS[provider].label : new URL(origin).host;
  });
  const name = [...new Set(names)].join(", ");

  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl">
      <Callout variant="warning" title={t("blockedTitle", { name })} className="bg-background">
        <p>{t("blockedBody", { name })}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setOrigins([])}>
          {t("blockedClose")}
        </Button>
      </Callout>
    </div>
  );
}
