// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Public partner page — for people who want to promote this app's products
// for a commission (Digistore24 affiliates). Everything on it is DERIVED:
// which products, what they pay and their promolinks come from
// config/digistore-products.json (`affiliate`), the two backoffice links from
// config/partner.json. No product in the programme → 404, and the footer link
// is gone too (lib/digistore/partner.ts).
//
// What it shows follows Digistore24's criteria for an affiliate support page
// (help centre, read 2026-12-19): the product, the commission, the benefits,
// the promolink and a way to reach the vendor — docs/digistore-affiliates.md.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { PublicHeader } from "@/components/public-header";
import { SiteFooter } from "@/components/site-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { availableLegalPages } from "@/lib/legal/pages";
import { partnerLinks, partnerOffers } from "@/lib/digistore/partner";
import { runtimeSyncEnv } from "@/lib/digistore/runtime-env";
import type { Locale } from "@/i18n/config";

export async function generateMetadata() {
  const t = await getTranslations("partner");
  return { title: t("title") };
}

export default async function PartnerPage() {
  const locale = (await getLocale()) as Locale;
  const offers = partnerOffers(locale, runtimeSyncEnv());
  if (offers.length === 0) notFound();

  const [t, legal] = await Promise.all([
    getTranslations("partner"),
    availableLegalPages(locale),
  ]);
  const { invitationUrl, materialsUrl } = partnerLinks();

  return (
    <>
      <PublicHeader />

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-12 sm:px-6">
        <div>
          <h1 className="text-3xl font-semibold text-balance sm:text-4xl">{t("title")}</h1>
          <p className="text-muted-foreground mt-3 text-balance">{t("subtitle")}</p>
        </div>

        <section className="flex flex-col gap-4" aria-labelledby="partner-products">
          <h2 id="partner-products" className="text-xl font-semibold">
            {t("productsTitle")}
          </h2>
          {offers.map((offer) => (
            <Card key={offer.key}>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg font-medium break-words">{offer.name}</h3>
                    {offer.tagline && (
                      <p className="text-muted-foreground text-sm">{offer.tagline}</p>
                    )}
                  </div>
                  <Badge>{t("commission", { percent: offer.commissionPercent })}</Badge>
                </div>
                {offer.autoAccept !== undefined && (
                  <p className="text-sm">
                    {offer.autoAccept ? t("autoAcceptYes") : t("autoAcceptNo")}
                  </p>
                )}
                {offer.promolinkPrefix && (
                  <div className="flex flex-col gap-1">
                    <p className="text-muted-foreground text-sm">{t("promolinkLabel")}</p>
                    <code className="bg-muted rounded-md px-3 py-2 text-sm break-all">
                      {offer.promolinkPrefix}
                      <span className="text-muted-foreground">{t("promolinkPlaceholder")}</span>/
                    </code>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
          <p className="text-muted-foreground text-sm">{t("commissionBasis")}</p>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="partner-join">
          <h2 id="partner-join" className="text-xl font-semibold">
            {t("joinTitle")}
          </h2>
          <p>{invitationUrl ? t("joinWithInvitation") : t("joinViaMarketplace")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {invitationUrl && (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <a href={invitationUrl} target="_blank" rel="noopener noreferrer">
                  {t("joinButton")}
                </a>
              </Button>
            )}
            {materialsUrl && (
              <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                <a href={materialsUrl} target="_blank" rel="noopener noreferrer">
                  {t("materialsButton")}
                </a>
              </Button>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-2" aria-labelledby="partner-contact">
          <h2 id="partner-contact" className="text-xl font-semibold">
            {t("contactTitle")}
          </h2>
          <p>
            {legal.includes("impressum")
              ? t.rich("contactImpressum", {
                  link: (chunks) => (
                    <Link href="/impressum" className="underline underline-offset-4">
                      {chunks}
                    </Link>
                  ),
                })
              : t("contactFallback")}
          </p>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
