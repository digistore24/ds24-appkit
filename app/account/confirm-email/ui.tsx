// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

"use client";

// What the confirmation page says, in its four states. A client component for
// one reason: the answer to the button has to appear where the button was, and
// the row it was about is gone by then — so the result comes from the action's
// own state and never from looking the token up again.
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, CircleCheck, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { confirmEmailChangeAction } from "./actions";

export type ConfirmEmailView =
  | { status: "ask" | "done" | "already"; email: string }
  | { status: "failed"; error: string };

export function ConfirmEmail({
  token,
  initial,
}: {
  token: string;
  initial: ConfirmEmailView;
}) {
  const t = useTranslations("confirmEmail");
  const [answer, action, pending] = useActionState<ConfirmEmailView | null, FormData>(
    confirmEmailChangeAction,
    null,
  );
  const view = answer ?? initial;

  if (view.status === "ask") {
    return (
      <>
        <Callout variant="warning" title={t("askTitle")}>
          {t("askBody", { email: view.email })}
        </Callout>
        <form action={action}>
          <input type="hidden" name="token" value={token} />
          <Button type="submit" className="w-full" disabled={pending}>
            <CircleCheck aria-hidden />
            {t("ctaConfirm")}
          </Button>
        </form>
      </>
    );
  }

  const ok = view.status !== "failed";
  return (
    <>
      <Callout
        variant={ok ? "success" : "danger"}
        title={ok ? t("successTitle") : t("failedTitle")}
      >
        {view.status === "failed"
          ? view.error
          : t(view.status === "done" ? "successBody" : "alreadyBody", { email: view.email })}
      </Callout>

      {!ok && <p className="text-muted-foreground text-sm">{t("failedHint")}</p>}

      <Button asChild className="w-full">
        <Link href={ok ? "/dashboard/account" : "/login"}>
          {ok ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
          {ok ? t("ctaAccount") : t("ctaLogin")}
          <ArrowRight aria-hidden />
        </Link>
      </Button>
    </>
  );
}
