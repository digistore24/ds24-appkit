// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { getTranslations } from "next-intl/server";

import { changeByToken } from "@/lib/email-change/manage";
import { EmailChangeError } from "@/lib/email-change/rules";
import { Card, CardContent } from "@/components/ui/card";
import { APP_NAME } from "@/lib/app";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandMark } from "@/components/brand-mark";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ConfirmEmail, type ConfirmEmailView } from "./ui";

export async function generateMetadata() {
  const t = await getTranslations("confirmEmail");
  return { title: t("title") };
}

// PUBLIC BY DESIGN — no session is required, and that is not an oversight to be
// tightened later: the mail lands in the NEW mailbox, which is routinely open on
// a different device from the one the request was made on — a phone, a work
// machine, somebody's laptop. Demanding a session here would strand exactly the
// person the feature exists for. The token is the authentication, it is
// single-use, it expires, and it was sent to the address it moves the account to.
//
// 🚨 **This page only LOOKS. The change is made by the button** —
// `confirmEmailChangeAction` in ./actions.ts, a POST.
//
// Until 2026-12-19 the GET itself moved the account, on the argument that a mail
// scanner following the link "completes a change the Member themselves asked for,
// to a mailbox they demonstrably control". Neither half holds. Whoever REQUESTS
// the change types the address, and nobody has proved anything about it yet —
// the link being followed was the proof, and a scanner or a link preview follows
// every link in every mail. So: sign up, ask to move to the address of a buyer
// who has no account here yet, wait for their mail gateway. The attacker's
// account then held the buyer's address AND their unclaimed purchases, and the
// buyer's own magic link signed them into it. A person pressing a button under a
// sentence that names the address is the step a scanner does not take.
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token: raw } = await searchParams;
  const token = typeof raw === "string" ? raw : "";
  const t = await getTranslations("confirmEmail");

  let view: ConfirmEmailView;
  try {
    const change = await changeByToken(token);
    view = { status: change.alreadyDone ? "already" : "ask", email: change.newEmail };
  } catch (error) {
    if (!(error instanceof EmailChangeError)) {
      console.error("[email-change] unexpected error on the confirm page:", error);
    }
    const tErrors = await getTranslations("errors");
    view = {
      status: "failed",
      error: tErrors(error instanceof EmailChangeError ? error.code : "unknown"),
    };
  }

  return (
    <main className="flex min-h-screen flex-col">
      <div className="flex items-center justify-end gap-2 p-4">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 p-6 pb-24">
        <div className="text-center">
          <BrandMark appName={APP_NAME} size="lg" className="mx-auto mb-5" />
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
        </div>

        {/* The same raised surface the sign-in wears, and — since `cn()` learnt
            the shorthand in lib/utils.ts — with no `!` on it; app/login/ui.tsx
            carries the whole argument above its own <Card>. The four pages on
            this frame get ONE face; two of them would otherwise differ only
            because one happened to be edited. */}
        <Card className="shadow-(--elevation-overlay)">
          <CardContent className="flex flex-col gap-4">
            <ConfirmEmail token={token} initial={view} />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
