// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The course on `/dashboard` — this module's filling of the `overview` slot.
//
// Launch feedback 2026-12: on a phone the members' area was "unintuitive". A
// buyer signed in, landed on the overview, and found a checklist and a plan
// name — the course they had paid for was behind the menu button. So every
// course this member HOLDS gets a card here, first on the page, with the one
// button that continues it.
//
// A server component that fetches its own rows (`lib/modules/slots.ts`): it is
// handed the viewer and nothing else. 🚨 Only held courses — an unbought one has
// no `standing`, and the course list is where somebody browses what is on offer.
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ModuleSlotProps } from "@/lib/modules/slots";

import { courseOffReason } from "../lib/config";
import { coursesWithStanding, continueHref } from "../lib/standing";
import { progress } from "../rules";

export default async function CourseOverviewCard({ viewer }: ModuleSlotProps) {
  // Off or broken: the course pages answer 404 to a member, so a card leading
  // there would be a dead end. The operator meets the diagnosis on the course
  // list, not here.
  if (courseOffReason() !== null) return null;

  const t = await getTranslations("courses");
  const held = (await coursesWithStanding(viewer.memberId, viewer.role)).filter(
    ({ entitled, standing }) => entitled && standing !== null,
  );
  if (held.length === 0) return null;

  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2">
      {held.map(({ course, standing }) => (
        <Card key={course.slug}>
          <CardHeader>
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {t("overviewEyebrow")}
            </p>
            <CardTitle level="h2">{course.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {standing && standing.total > 0 ? (
              <div className="flex flex-col gap-2">
                <div
                  role="progressbar"
                  aria-valuenow={progress(standing.done, standing.total)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t("progressTitle")}
                  className="bg-muted h-2 w-full overflow-hidden rounded-full"
                >
                  <div
                    className="bg-primary h-full"
                    style={{ width: `${progress(standing.done, standing.total)}%` }}
                  />
                </div>
                <p className="text-muted-foreground text-sm">
                  {t("progressCount", { done: standing.done, total: standing.total })}
                </p>
              </div>
            ) : null}
            {standing?.next ? (
              <p className="text-sm">
                {t.rich("nextStep", {
                  title: standing.next.title,
                  lesson: (chunks) => <span className="font-medium">{chunks}</span>,
                })}
              </p>
            ) : null}
            <Button asChild className="w-full sm:w-auto">
              <Link href={continueHref(course.slug, standing)}>
                {standing?.next && standing.done > 0 ? t("listResume") : t("listOpen")}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
