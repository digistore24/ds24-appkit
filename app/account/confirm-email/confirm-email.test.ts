// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// 🚨 Opening the mailed link changes nothing; pressing the button does.
//
// Mail gateways and link previews open every link in every mail. While the GET
// itself moved the account, anybody could ask to move THEIR account to a buyer's
// address and let the buyer's own scanner confirm it — and the unclaimed
// purchases under that address came along.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { changeByToken, confirmEmailChange, claimOrdersFor, sendCredentialChangeEmail } = vi.hoisted(
  () => ({
    changeByToken: vi.fn(),
    confirmEmailChange: vi.fn(),
    claimOrdersFor: vi.fn(),
    sendCredentialChangeEmail: vi.fn(),
  }),
);

vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/email-change/manage", () => ({ changeByToken, confirmEmailChange }));
vi.mock("@/lib/digistore/claim", () => ({ claimOrdersFor }));
vi.mock("@/lib/email", () => ({ sendCredentialChangeEmail, isEmailLoginEnabled: () => true }));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/language-switcher", () => ({ LanguageSwitcher: () => null }));
vi.mock("@/components/brand-mark", () => ({ BrandMark: () => null }));
vi.mock("./ui", () => ({ ConfirmEmail: () => null }));

import { EmailChangeError } from "@/lib/email-change/rules";
import { confirmEmailChangeAction } from "./actions";
import ConfirmEmailPage from "./page";

const form = (token: string) => {
  const data = new FormData();
  data.set("token", token);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  changeByToken.mockResolvedValue({ newEmail: "new@example.com", alreadyDone: false });
  confirmEmailChange.mockResolvedValue({
    applied: true,
    memberId: "member-1",
    oldEmail: "old@example.com",
    newEmail: "new@example.com",
  });
  claimOrdersFor.mockResolvedValue({ attributed: 0, credited: 0, granted: 0 });
});

describe("the page — a GET", () => {
  it("🚨 looks the change up and neither confirms it nor claims a purchase", async () => {
    await ConfirmEmailPage({ searchParams: Promise.resolve({ token: "tok" }) });

    expect(changeByToken).toHaveBeenCalledWith("tok");
    expect(confirmEmailChange).not.toHaveBeenCalled();
    expect(claimOrdersFor).not.toHaveBeenCalled();
    expect(sendCredentialChangeEmail).not.toHaveBeenCalled();
  });
});

describe("the button — a POST", () => {
  it("moves the account, claims the purchases, and warns the old address", async () => {
    const view = await confirmEmailChangeAction(null, form("tok"));

    expect(view).toEqual({ status: "done", email: "new@example.com" });
    expect(confirmEmailChange).toHaveBeenCalledWith("tok");
    expect(claimOrdersFor).toHaveBeenCalledWith("member-1", "new@example.com");
    expect(sendCredentialChangeEmail.mock.calls[0]![0]).toBe("old@example.com");
  });

  it("claims nothing when the link is refused", async () => {
    confirmEmailChange.mockRejectedValue(new EmailChangeError("changeExpired"));

    expect(await confirmEmailChangeAction(null, form("tok"))).toEqual({
      status: "failed",
      error: "changeExpired",
    });
    expect(claimOrdersFor).not.toHaveBeenCalled();
  });

  it("pressed twice is not an error", async () => {
    confirmEmailChange.mockResolvedValue({ applied: false, alreadyDone: true, newEmail: "new@example.com" });
    expect((await confirmEmailChangeAction(null, form("tok"))).status).toBe("already");
    expect(claimOrdersFor).not.toHaveBeenCalled();
  });
});
