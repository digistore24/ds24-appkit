// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CheckCircle2, CircleDashed, FlaskConical, Rocket } from "lucide-react";

import { requireOwner } from "@/lib/authz";
import { appEnv } from "@/lib/env-guard";
import { operationalState, type OpsComponentState } from "@/lib/ops/health";
import { journeyFacts, journeyState } from "@/scripts/dev/journey.mjs";
import { journeyJson } from "@/scripts/dev/journey-render.mjs";
import { PROOFS, readProofs } from "@/scripts/dev/proofs.mjs";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export async function generateMetadata() {
  const t = await getTranslations("launch");
  return { title: t("title") };
}

// The operator's "from prototype to sale" page — what is set up, what was
// TESTED, and the one next step (field report 2026-11: "an overview of what is
// set up, what has been successfully tested and which step comes next would
// take away a lot of uncertainty").
//
// It reads and writes nothing of its own. Every fact comes from the one place
// that already answers it, so this page cannot grow a second opinion:
//
//   · progress and next step — `node run.mjs journey` (scripts/dev/journey.mjs)
//   · tested                 — `.dev/proofs.json`   (scripts/dev/proofs.mjs)
//   · live                   — `operationalState()` (lib/ops/health.ts), the
//                              same facts `node run.mjs health` prints
//
// The first two are about the PROJECT FOLDER the app is built in, so they show
// in DEV only: on a host the folder is a deploy, its `.env` is the host's and
// `.dev/` does not exist — the page would report a state nobody is in.
//
// `process.cwd()` and not the scripts' own location: bundled, `import.meta.url`
// points into `.next/`, and the project root is where Next runs.

// Keyed by every proof id, so a new proof without a label is a type error
// rather than a proof the page silently leaves out.
const PROOF_LABEL: Record<keyof typeof PROOFS, "proofPurchaseLocal" | "proofLiveIpnProd" | "proofHealthProd"> = {
  "purchase-local": "proofPurchaseLocal",
  "live-ipn-prod": "proofLiveIpnProd",
  "health-prod": "proofHealthProd",
};

function StateBadge({ state, label }: { state: OpsComponentState; label: string }) {
  const variant = state === "ok" ? "secondary" : state === "finding" ? "destructive" : "outline";
  return <Badge variant={variant}>{label}</Badge>;
}

export default async function LaunchPage() {
  await requireOwner();
  const [t, format, locale] = await Promise.all([getTranslations("launch"), getFormatter(), getLocale()]);
  const inDev = appEnv(process.env.APP_ENV) === "development";
  const root = process.cwd();

  const journey = inDev ? journeyJson(journeyState(journeyFacts(root))) : null;
  const proofs = inDev ? readProofs(root) : {};
  const live = await operationalState({ now: new Date() });

  // Journey titles are written as phrases ("the plan"); a heading wants a capital.
  const titleOf = (title: { de: string; en: string }) => {
    const text = locale === "de" ? title.de : title.en;
    return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  };
  // Required steps only: the optional extras are a shelf, not a debt, and
  // counting them made "1 of 20" out of a build that was nearly finished.
  const required = (phaseId: string) => journey?.rows.filter((row) => row?.phase === phaseId && !row.optional) ?? [];
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const stateLabel = (state: OpsComponentState) => t(`state_${state}`);
  const tested = Object.entries(proofs).filter(([id]) => id in PROOFS && id in PROOF_LABEL);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      <div className="grid gap-4 lg:grid-cols-2">
        {journey ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("progressTitle")}</CardTitle>
              <CardDescription>{t("progressBody")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-1.5 text-sm">
                {journey.phases.map((phase) => (
                  <li key={phase.id} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      {required(phase.id).every((row) => row?.state === "done") ? (
                        <CheckCircle2 aria-hidden className="text-primary size-4" />
                      ) : (
                        <CircleDashed aria-hidden className="text-muted-foreground size-4" />
                      )}
                      {phase.num}. {titleOf(phase.title)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {t("phaseCount", {
                        done: required(phase.id).filter((row) => row?.state === "done").length,
                        steps: required(phase.id).length,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="border-t pt-3 text-sm">
                <p className="font-medium">{t("nextTitle")}</p>
                <p className="text-muted-foreground">
                  {journey.next
                    ? `${journey.next.step ? `${journey.next.step} ` : ""}${titleOf(journey.next.title)}`
                    : t("nextNone")}
                </p>
              </div>
              <p className="text-muted-foreground text-xs">
                {t.rich("journeyHint", { code: (chunks) => <code>{chunks}</code> })}
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{t("progressTitle")}</CardTitle>
              <CardDescription>
                {t.rich("progressElsewhere", { code: (chunks) => <code>{chunks}</code> })}
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        {inDev &&
          (tested.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title={t("testedNoneTitle")}
              description={t.rich("testedNoneBody", { code: (chunks) => <code>{chunks}</code> })}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{t("testedTitle")}</CardTitle>
                <CardDescription>{t("testedBody")}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  {tested.map(([id, proof]) => (
                    <li key={id} className="flex items-start gap-2">
                      <CheckCircle2 aria-hidden className="text-primary mt-0.5 size-4 shrink-0" />
                      <span>
                        {t(PROOF_LABEL[id as keyof typeof PROOFS])}
                        <span className="text-muted-foreground"> · {t("testedAt", { date: date(proof.at) })}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="bg-primary/10 text-primary mb-2 grid size-9 place-items-center rounded-lg">
              <Rocket aria-hidden className="size-4.5" />
            </div>
            <CardTitle>{t("liveTitle")}</CardTitle>
            <CardDescription>{t("liveBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              <li className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{t("ipnTitle")}</span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {live.ipn.lastEventAt ? t("ipnLast", { date: date(live.ipn.lastEventAt) }) : t("ipnNever")}
                  </span>
                </span>
                <StateBadge state={live.ipn.state} label={stateLabel(live.ipn.state)} />
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{t("mailTitle")}</span>
                <StateBadge state={live.mail.state} label={stateLabel(live.mail.state)} />
              </li>
              <li className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{t("mediaTitle")}</span>
                <StateBadge state={live.media.state} label={stateLabel(live.media.state)} />
              </li>
            </ul>
            <p className="text-muted-foreground mt-3 text-xs">
              {t.rich("liveHint", { code: (chunks) => <code>{chunks}</code> })}
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
