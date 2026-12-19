// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Next's file convention: this becomes `/sitemap.xml`. What it lists, and why
// it is empty outside PRODUCTION, is `lib/seo/indexing.ts`. A page with
// dynamic entries (guides, articles) adds them here — read from the same place
// its own page reads them — and never invents a `lastModified`.
//
// Public by nature, like `app/manifest.ts`: the proxy's matcher skips paths
// with a dot, and `app/route-protection.test.ts` scans pages and handlers only.
import type { MetadataRoute } from "next";

import { hasPartnerProgramme } from "@/lib/digistore/partner";
import { buildSitemap } from "@/lib/seo/indexing";

// Read at request time: APP_ENV and APP_URL are the HOST's, not the build's.
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  // `/partner` answers 404 while no product pays a commission — not listed then.
  const partner = hasPartnerProgramme();
  return buildSitemap().filter((entry) => partner || new URL(entry.url).pathname !== "/partner");
}
