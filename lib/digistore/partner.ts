// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What the public page `/partner` offers a would-be affiliate — DERIVED from
// the product registry, never kept beside it. An offering is in the programme
// while its `affiliate.commissionPercent` is above 0 and it can be bought on
// its own (`isListed`): a partner's promolink leads to the sales page, and an
// upsell-only product has none a stranger could buy from.
//
// No offering in it → no page (`app/partner/page.tsx` answers 404) and no
// footer link. That is the switch; there is no other.
import partnerFile from "@/config/partner.json";

import { promolinkPrefix } from "./affiliate.mjs";
import {
  checkoutProductFor,
  listedProducts,
  type ProductDef,
  type SyncEnv,
} from "./products";

export interface PartnerOffer {
  key: string;
  name: string;
  tagline?: string;
  commissionPercent: number;
  /** `true`/`false` as the registry says; `undefined` when it says nothing. */
  autoAccept?: boolean;
  /** The promolink up to the partner's own id, or null before the product exists. */
  promolinkPrefix: string | null;
}

/** The offerings in the partner programme, for one language and environment. */
export function partnerOffers(
  locale: string,
  env: SyncEnv,
  products: ProductDef[] = listedProducts(),
): PartnerOffer[] {
  return products
    .filter((def) => (def.affiliate?.commissionPercent ?? 0) > 0)
    .map((def) => {
      const target = checkoutProductFor(def, locale, env);
      return {
        key: def.key,
        name: def.name,
        tagline: def.tagline,
        commissionPercent: def.affiliate!.commissionPercent,
        autoAccept: def.affiliate!.autoAccept,
        promolinkPrefix: target ? promolinkPrefix(target.productId) : null,
      };
    });
}

/** Does this app have a partner programme at all? */
export function hasPartnerProgramme(products: ProductDef[] = listedProducts()): boolean {
  return products.some((def) => (def.affiliate?.commissionPercent ?? 0) > 0);
}

export interface PartnerLinks {
  invitationUrl: string | null;
  materialsUrl: string | null;
}

/**
 * A link from `config/partner.json`, or null — an https address only. Anything
 * else is refused when this module loads (`partnerLinkProblems`), so a page
 * never renders a `javascript:` or plain-http link a stranger would click.
 */
function httpsOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** The fields of `config/partner.json` that are set but not an https address. */
export function partnerLinkProblems(raw: Record<string, unknown>): string[] {
  return (["invitationUrl", "materialsUrl"] as const)
    .filter((field) => raw[field] != null && httpsOrNull(raw[field]) === null)
    .map((field) => `config/partner.json: "${field}" must be an https address or null — it is ${JSON.stringify(raw[field])}`);
}

{
  const problems = partnerLinkProblems(partnerFile as Record<string, unknown>);
  if (problems.length > 0) throw new Error(problems.join("; "));
}

export function partnerLinks(raw: Record<string, unknown> = partnerFile as Record<string, unknown>): PartnerLinks {
  return {
    invitationUrl: httpsOrNull(raw.invitationUrl),
    materialsUrl: httpsOrNull(raw.materialsUrl),
  };
}
