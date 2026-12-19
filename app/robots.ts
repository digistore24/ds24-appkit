// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Next's file convention: this becomes `/robots.txt`. Outside PRODUCTION it
// says `Disallow: /` — a staging app must never be indexed beside the live one.
// The rules themselves are `lib/seo/indexing.ts`.
import type { MetadataRoute } from "next";

import { buildRobots } from "@/lib/seo/indexing";

// Read at request time: APP_ENV and APP_URL are the HOST's, not the build's.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return buildRobots();
}
