// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

"use server";

// The one thing that moves an account to a new address — behind a POST, so that
// a mail scanner or a link preview opening the mailed link changes nothing. Why
// that matters is told above the page component.
//
// PUBLIC BY DECISION (`app/action-guard-presence.test.ts` carries the line): the
// single-use token mailed to the new address is the authentication, and whoever
// holds it is routinely not signed in on that device. Nothing else is read from
// the form.
import { getTranslations } from "next-intl/server";

import { confirmEmailChange } from "@/lib/email-change/manage";
import { EmailChangeError } from "@/lib/email-change/rules";
import type { ConfirmEmailView } from "./ui";

export async function confirmEmailChangeAction(
  _prev: ConfirmEmailView | null,
  formData: FormData,
): Promise<ConfirmEmailView> {
  let result;
  try {
    result = await confirmEmailChange(String(formData.get("token") ?? ""));
  } catch (error) {
    if (!(error instanceof EmailChangeError)) {
      console.error("[email-change] unexpected error on confirm:", error);
    }
    const t = await getTranslations("errors");
    return {
      status: "failed",
      error: t(error instanceof EmailChangeError ? error.code : "unknown"),
    };
  }

  // Pressed twice. Nothing to do, and nothing that deserves a red page.
  if (!result.applied) return { status: "already", email: result.newEmail };

  // Purchases made under the new address, before this person had an account
  // there. Proving control of an address is proving control of it — the same
  // claim that runs at first sign-in (auth.ts), for the same reason.
  //
  // Wrapped, and the failure is swallowed on purpose: the address HAS moved by
  // now. A throw here would show a red page for a change that succeeded, and the
  // claim retries by itself at the Member's next sign-in.
  try {
    const { claimOrdersFor } = await import("@/lib/digistore/claim");
    const claim = await claimOrdersFor(result.memberId, result.newEmail);
    if (claim.attributed || claim.credited || claim.granted) {
      console.info(
        `[email-change] member=${result.memberId} claimed on confirm — attributed=${claim.attributed} credited=${claim.credited} granted=${claim.granted}`,
      );
    }
  } catch (error) {
    console.error(
      `[email-change] claim FAILED for member=${result.memberId} — they may have paid under their new address and received nothing:`,
      error,
    );
  }

  // The warning to the address the account just LEFT. If this move was not the
  // owner's doing, this mail is the only way they will ever find out — and the
  // only reason they can still reach the Operator in time. It must never be able
  // to undo the change that has already happened.
  try {
    const { sendCredentialChangeEmail, isEmailLoginEnabled } = await import("@/lib/email");
    if (result.oldEmail && isEmailLoginEnabled()) {
      await sendCredentialChangeEmail(
        result.oldEmail,
        "emailChanged",
        new Date(),
        result.newEmail,
      );
    }
  } catch (error) {
    console.error("[email-change] notice to the old address could not be sent:", error);
  }

  return { status: "done", email: result.newEmail };
}
