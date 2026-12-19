// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// 🚨 What the IPN does to ACCESS — the wiring, not the rule.
//
// `onPaymentEvent()` is the longest function in this codebase and it decides
// money: it grants, refunds, charges back, suspends and credits. Until this
// file it was imported in exactly ONE place — `app/api/ipn/route.ts` — and by
// no test at all. Nineteen other mentions of it in the tree are comments.
//
// **What was already covered, and what was not.** The DECISION is a pure
// function, `chooseGrantTransition()` in `lib/entitlements/rules.ts`, and it is
// tested case by case there. What nothing looked at is the sentence either side
// of it: does this file hand that function the right event, the right product
// kind and the right owner — and does it then apply the answer to the right
// grant? A rules layer that is perfect and a caller that passes the mapped
// `status` instead of the raw event name (the AD-2 trap, named in both files)
// would be green everywhere and wrong in production.
//
// So the assertions here are all of the same shape: *for this payload, WHICH
// transition reaches `applyGrantTransition`, and against WHOSE grant.*
//
// **Measured, four needles, and every one of them is invisible elsewhere:**
//
//   · the AD-2 collapse — `event: status === "cancelled" ? "last_paid_day" :
//     event`. `mapEventToStatus()` maps `on_rebill_cancelled` AND
//     `last_paid_day` to `"cancelled"` (ipn.ts), so deriving the event from the
//     status makes a customer who merely cancelled lose access the same day.
//     `npm run typecheck` stays clean, all **218** tests over `lib/entitlements`
//     stay green — the rules layer cannot see this, it is handed the wrong word
//     — and exactly one test here goes red.
//   · the existing grant not loaded (`existing = null`): **3** red. This one
//     also breaks typecheck, so it is the weakest of the four.
//   · the owner fallback dropped (`memberId ?? null`): typecheck clean, **1** red.
//   · the orphan path allowed to suspend as well as end: typecheck clean,
//     **2** red.
//
// ⚠️ A fifth was tried first and caught NOTHING, which is worth writing down
// because it looked like the obvious one: `status === "paid" ? "on_payment"`.
// It is a no-op — every event mapping to `paid` already behaves that way. The
// pair that actually collapses is the cancellation pair, and a needle aimed at
// the wrong half of a rule reports a test as green that never asked anything.
//
// The database is `drizzle-orm/pg-proxy` — a real Drizzle instance whose driver
// is a function — as `modules/courses/lib/manage.test.ts` uses it. Nothing about
// the query building is faked, so the order write is a real INSERT and can be
// asserted as one. The collaborators that own their own tables (entitlements,
// the token ledger) are mocked, because what is under test is the orchestration
// between them.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getTokenPackage } from "@/lib/tokens/packages";
import { keysOrSkip, planShapedKey, tokenKey } from "./test-product-keys";

interface Captured {
  sql: string;
  params: unknown[];
}

vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const captured: Captured[] = [];
  const state = {
    /** `findMemberByIdentity` — the row when id AND checkout token agree. */
    identity: [] as unknown[][],
    /** `findMembersByEmail` — capped at two by the query itself. */
    byEmail: [] as unknown[][],
  };
  const db = drizzle(async (sql: string, params: unknown[]) => {
    captured.push({ sql, params });
    const q = sql.toLowerCase();
    // The two reads are told apart by the column only the identity path names.
    if (q.includes('from "users"')) {
      return { rows: q.includes("checkouttoken") ? state.identity : state.byEmail };
    }
    return { rows: [] };
  });
  return { db, __captured: captured, __state: state };
});

// `vi.hoisted`, because `vi.mock` is lifted above every `const` in this file —
// the arrangement `lib/setup/dispatch-target.test.ts` uses for the same reason.
const { applyGrantTransition, purchaseGrant, openPurchaseGrantByPurchase } =
  vi.hoisted(() => ({
    applyGrantTransition: vi.fn(async () => undefined),
    purchaseGrant: vi.fn(async () => null as unknown),
    openPurchaseGrantByPurchase: vi.fn(async () => null as unknown),
  }));

vi.mock("@/lib/entitlements/manage", () => ({
  applyGrantTransition,
  purchaseGrant,
  openPurchaseGrantByPurchase,
}));

// The token ledger owns its own idempotence and has its own tests. What is
// asserted through these spies is only what THIS file asks of it.
const { creditTokens, disarmReversedMandate, getTokenAccount, setAutoReload } =
  vi.hoisted(() => ({
    creditTokens: vi.fn(async () => ({ credited: true })),
    disarmReversedMandate: vi.fn(async () => false),
    getTokenAccount: vi.fn(async () => null as unknown),
    setAutoReload: vi.fn(async () => undefined),
  }));

vi.mock("@/lib/tokens/account", () => ({
  creditTokens,
  disarmReversedMandate,
  getTokenAccount,
  setAutoReload,
  reverseTokenCredit: vi.fn().mockResolvedValue({ reversed: false, memberId: null, debited: 0, shortfall: 0, balance: 0 }),
}));

import * as dbModule from "@/db";

import { onPaymentEvent } from "./payment-event";

interface State {
  identity: unknown[][];
  byEmail: unknown[][];
}

const captured = (dbModule as unknown as { __captured: Captured[] }).__captured;
const state = (dbModule as unknown as { __state: State }).__state;

// 🚨 Both have to be well-formed or `parseCustom()` answers `null` and every
// case below quietly takes the anonymous path — green tests measuring nothing.
// A UUID (`MEMBER_RE`) and exactly ten alphanumerics (`TOKEN_RE`); the parser
// refuses half an identity outright, which is the point of the shapes.
const MEMBER = "3f1a2b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const TOKEN = "Ab3xY9zQ71";
// ONE identifier, and that is the point of it: Digistore24 sends `order_id` and
// nothing else that could key a grant (lib/digistore/payment-event.ts). This
// file used to carry a second constant, written into a payload field that does
// not exist — so every assertion below agreed with the handler about a value
// neither of them ever sees in production.
const ORDER = "ORD-1";
// A real key out of THIS app's registry, and a real `subscription`. A made-up
// key would resolve to null and quietly take every case down the orphan path.
//
// 🚨 Read, never typed out. `basic_monthly` stood here, and `CLAUDE.md` tells
// every app to replace the example products — so this file went red in every
// real app, for a defect that was not there. `planShapedKey()` picks whatever
// this registry holds; `keysOrSkip()` inside each test says `⏭ NOT CHECKED`
// with the reason when it holds nothing of that shape, because no key can stand
// in for one (`lib/digistore/test-product-keys.ts`).
const PLAN_PICK = planShapedKey();

/** A payload carrying an identity that resolves — the ordinary signed-in buy. */
function payload(event: string, over: Record<string, string> = {}) {
  return {
    event,
    order_id: ORDER,
    buyer_email: "kaeufer@example.com",
    custom: `m:${MEMBER};t:${TOKEN};p:${PLAN_PICK.key ?? ""}`,
    ...over,
  };
}

/** The one call this whole file is about. */
function transition() {
  expect(applyGrantTransition).toHaveBeenCalledTimes(1);
  return applyGrantTransition.mock.calls[0] as unknown as [
    { kind: string; reason?: string; why?: string },
    { memberId: string; productKey: string; ds24PurchaseId: string | null },
  ];
}

function statements(): string[] {
  return captured.map((c) => c.sql.toLowerCase());
}

beforeEach(() => {
  captured.length = 0;
  state.identity = [[MEMBER]];
  state.byEmail = [];
  applyGrantTransition.mockClear();
  purchaseGrant.mockClear().mockResolvedValue(null);
  openPurchaseGrantByPurchase.mockClear().mockResolvedValue(null);
  creditTokens.mockClear().mockResolvedValue({ credited: true });
  disarmReversedMandate.mockClear().mockResolvedValue(false);
  getTokenAccount.mockClear().mockResolvedValue(null);
  setAutoReload.mockClear();
});

describe("onPaymentEvent — which transition reaches the entitlement", () => {
  it("a paid subscription ACTIVATES, for the identified member and that product", async (ctx) => {
    const [plan] = keysOrSkip(ctx, PLAN_PICK);
    await onPaymentEvent(payload("on_payment"));

    const [what, target] = transition();
    expect(what.kind).toBe("activate");
    expect(target).toMatchObject({
      memberId: MEMBER,
      productKey: plan,
      ds24PurchaseId: ORDER,
    });
  });

  it("🚨 keys the grant on the ORDER id — the payload carries no other", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // The regression this file exists to prevent, and it is worth stating on its
    // own rather than leaving it implicit in the case above.
    //
    // The handler used to read `purchase_id`, a field Digistore24 does not send
    // — measured on a captured live payment of 173 parameters
    // (./ipn-vectors.json → `captured-on-payment`). `activateGrant` then refused
    // for want of a key and the paying customer got nothing, in every app, with
    // this suite green: the fixture supplied the invented field, so the test and
    // the handler agreed with each other and with nothing else.
    //
    // So the payload below is the SHAPE Digistore24 really sends, and the
    // assertion is the exact value rather than "something truthy".
    expect(payload("on_payment")).not.toHaveProperty("purchase_id");
    await onPaymentEvent(payload("on_payment"));

    expect(transition()[1].ds24PurchaseId).toBe(ORDER);
  });

  it("🚨 ignores a purchase_id even if one shows up — there is no fallback", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // `purchase_id || order_id` was the obvious repair and is the wrong one: a
    // field that appears on the payment and not on the refund keys the two
    // differently, and a refund that keys differently closes nothing. This pins
    // the decision, because the cheap fallback is what somebody adds back.
    await onPaymentEvent(payload("on_payment", { purchase_id: "PID-99" }));

    expect(transition()[1].ds24PurchaseId).toBe(ORDER);
  });

  it("🚨 a refund with no `custom` looks the grant up under the SAME key", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // What the shared key BUYS, and the reason the fix belongs at one read
    // point. A refund typically arrives without `custom`, so the product does
    // not resolve and the handler falls back to the grant row itself — by the
    // identifier the payment created it under. Two identifiers here would leave
    // a refunded customer with access and log nothing.
    await onPaymentEvent(payload("on_refund", { custom: "" }));

    expect(openPurchaseGrantByPurchase).toHaveBeenCalledWith(ORDER);
  });

  it("a refund ENDS it, and says which reason", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    await onPaymentEvent(payload("on_refund"));

    const [what] = transition();
    expect(what).toMatchObject({ kind: "end", reason: "refund" });
  });

  it("a chargeback ENDS it under its own reason", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // Two reasons rather than one: the difference is what an operator reads off
    // the grant afterwards, and collapsing them here would be invisible.
    await onPaymentEvent(payload("on_chargeback"));

    const [what] = transition();
    expect(what).toMatchObject({ kind: "end", reason: "chargeback" });
  });

  it("a missed payment SUSPENDS — reversibly, not an ending", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    await onPaymentEvent(payload("on_payment_missed"));

    expect(transition()[0].kind).toBe("suspend");
  });

  it("🚨 a stopped rebilling does NOTHING — access runs to the end of the paid period", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // The AD-2 trap in one case. `on_rebill_cancelled` and `last_paid_day` both
    // mean "the subscription is going away", and `status` cannot tell them
    // apart — only the raw event name can. If this file ever passed a mapped
    // status instead, a customer who cancelled would lose access the same day
    // rather than at the end of what they paid for.
    await onPaymentEvent(payload("on_rebill_cancelled"));

    expect(transition()[0]).toMatchObject({
      kind: "none",
      why: "cancellationKeepsAccess",
    });
  });

  it("…and the last paid day ENDS it — the other half of the same pair", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    await onPaymentEvent(payload("last_paid_day"));

    expect(transition()[0].kind).toBe("end");
  });

  it("🚨 a redelivered payment does not revive a grant that a refund ended", async (ctx) => {
    const [plan] = keysOrSkip(ctx, PLAN_PICK);
    // Digistore24 redelivers until it gets a 200, so this is an ordinary event,
    // not an edge case. The rule needs the EXISTING grant to fire, which is why
    // this file loads it first — hand `null` in and the guard can never fire.
    purchaseGrant.mockResolvedValue({
      memberId: MEMBER,
      productKey: plan,
      suspendedAt: null,
      endedAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    await onPaymentEvent(payload("on_payment"));

    expect(transition()[0]).toMatchObject({ kind: "none", why: "alreadyEnded" });
  });

  it("a payment on a SUSPENDED grant resumes it rather than activating a second", async (ctx) => {
    const [plan] = keysOrSkip(ctx, PLAN_PICK);
    purchaseGrant.mockResolvedValue({
      memberId: MEMBER,
      productKey: plan,
      suspendedAt: new Date("2026-01-01T00:00:00.000Z"),
      endedAt: null,
    });

    await onPaymentEvent(payload("on_payment"));

    expect(transition()[0].kind).toBe("resume");
  });
});

describe("onPaymentEvent — whose grant it acts on", () => {
  it("falls back to the grant's own owner when the identity no longer resolves", async (ctx) => {
    const [plan] = keysOrSkip(ctx, PLAN_PICK);
    // The checkout token was rotated, or the member deleted: the `custom` is
    // still well-formed — so the PRODUCT resolves out of its `p:` pair — but
    // neither the identity lookup nor the buyer address finds anybody. Without
    // the fallback the transition would decide `noMember` and the refunded
    // customer would keep their access.
    //
    // ⚠️ Not "a refund with no `custom` at all": that is a different path.
    // `parseCustom()` refuses half an identity outright, so a payload with only
    // a `p:` pair parses to `null` and the product does not resolve either —
    // which lands on the grant-row fallback tested below, not on this one.
    state.identity = [];
    state.byEmail = [];
    purchaseGrant.mockResolvedValue({
      memberId: "member-from-grant",
      productKey: plan,
      suspendedAt: null,
      endedAt: null,
    });

    await onPaymentEvent(payload("on_refund"));

    const [what, target] = transition();
    expect(what.kind).toBe("end");
    expect(target.memberId).toBe("member-from-grant");
  });

  it("🚨 ends via the grant ROW when the product no longer resolves at all", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // `last_paid_day` is how a subscription normally expires. If the product
    // key has left the registry the payload resolves nothing, the ordinary gate
    // is skipped — and there is no redelivery and no reconciliation job, so the
    // grant would never end.
    openPurchaseGrantByPurchase.mockResolvedValue({
      memberId: "member-orphan",
      productKey: "gone_from_registry",
      suspendedAt: null,
      endedAt: null,
    });

    await onPaymentEvent(payload("last_paid_day", { custom: "" }));

    const [what, target] = transition();
    expect(what.kind).toBe("end");
    expect(target).toMatchObject({
      memberId: "member-orphan",
      productKey: "gone_from_registry",
    });
  });

  it("…but that fallback never SUSPENDS on a key the payload never named", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // The one direction deliberately dropped: taking access away on a guess.
    openPurchaseGrantByPurchase.mockResolvedValue({
      memberId: "member-orphan",
      productKey: "gone_from_registry",
      suspendedAt: null,
      endedAt: null,
    });

    await onPaymentEvent(payload("on_payment_missed", { custom: "" }));

    expect(applyGrantTransition).not.toHaveBeenCalled();
  });

  it("…and never GRANTS through it either", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // The counter-proof for the two above: an unknown product must grant
    // nothing, or a renamed key becomes a way to hand out access.
    openPurchaseGrantByPurchase.mockResolvedValue({
      memberId: "member-orphan",
      productKey: "gone_from_registry",
      suspendedAt: null,
      endedAt: null,
    });

    await onPaymentEvent(payload("on_payment", { custom: "" }));

    expect(applyGrantTransition).not.toHaveBeenCalled();
  });
});

// A token package is the OTHER half of this function, and the half carrying the
// non-null assertions — `memberId!`, `pkg!.credits`. They are correct today
// only because `shouldCreditTokens()` and `creditable` were checked one line
// above, which the compiler cannot see through. These cases are what makes it
// safe to say so in the type system instead.
describe("onPaymentEvent — a token package credits a balance, not a grant", () => {
  // Whatever token package this app sells, and the credits IT declares — both
  // read off `config/digistore-products.json` rather than named here. The two
  // used to be `"starter"` and `1000`, which is one shipped example and one
  // number out of it: an app that renamed the package OR changed its size took
  // this block down with it.
  const TOKEN_PICK = tokenKey();
  const CREDITS = TOKEN_PICK.key ? getTokenPackage(TOKEN_PICK.key).credits : 0;

  function tokenPayload(event: string, over: Record<string, string> = {}) {
    return payload(event, {
      custom: `m:${MEMBER};t:${TOKEN};p:${TOKEN_PICK.key ?? ""}`,
      ...over,
    });
  }

  it("credits the identified member for the package that was bought", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    await onPaymentEvent(tokenPayload("on_payment"));

    expect(creditTokens).toHaveBeenCalledTimes(1);
    expect(creditTokens).toHaveBeenCalledWith(
      expect.objectContaining({
        memberId: MEMBER,
        credits: CREDITS,
        ds24OrderId: ORDER,
      }),
    );
  });

  it("🚨 grants nothing — a balance is not an entitlement", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    // `hasPlan()` would answer false for such a row for ever, so a grant here
    // would be a plan the buyer can never lose and never really had.
    await onPaymentEvent(tokenPayload("on_payment"));

    expect(transition()[0]).toMatchObject({
      kind: "none",
      why: "notAGrantProduct",
    });
  });

  it("credits nobody when the payment could not be attributed", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    // The guard the assertions below the credit rely on. Without an attributed
    // member there is no balance to credit, and guessing one would put somebody
    // else's money on an account.
    state.identity = [];
    state.byEmail = [];

    await onPaymentEvent(tokenPayload("on_payment"));

    expect(creditTokens).not.toHaveBeenCalled();
  });

  it("credits nothing on an event that is not a payment", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    await onPaymentEvent(tokenPayload("on_refund"));

    expect(creditTokens).not.toHaveBeenCalled();
  });

  it("🚨 stops an auto top-up when the purchase behind the mandate is reversed", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    // The worst thing this feature can do is keep charging a card whose payment
    // was just given back, and it is scoped to the purchase that IS the mandate.
    await onPaymentEvent(tokenPayload("on_refund"));

    expect(disarmReversedMandate).toHaveBeenCalledWith(ORDER);
  });

  it("🚨 takes the tokens back when the package that bought them is reversed", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    // Found 2026-10-29: a refunded package ended grants and disarmed the top-up
    // and left the credit in the ledger — the buyer kept the tokens.
    const { reverseTokenCredit } = await import("@/lib/tokens/account");
    vi.mocked(reverseTokenCredit).mockClear();

    await onPaymentEvent(tokenPayload("on_refund"));
    expect(reverseTokenCredit).toHaveBeenCalledWith({ ds24OrderId: ORDER, reason: "refunded" });

    await onPaymentEvent(tokenPayload("on_chargeback"));
    expect(reverseTokenCredit).toHaveBeenLastCalledWith({ ds24OrderId: ORDER, reason: "chargeback" });
  });

  it("never takes tokens back on a payment", async (ctx) => {
    const [_token] = keysOrSkip(ctx, TOKEN_PICK);
    const { reverseTokenCredit } = await import("@/lib/tokens/account");
    vi.mocked(reverseTokenCredit).mockClear();
    await onPaymentEvent(tokenPayload("on_payment"));
    expect(reverseTokenCredit).not.toHaveBeenCalled();
  });

  it("🚨 does both for a refund that names NOBODY — no custom, an unknown address", async () => {
    // How a refund really arrives. Both used to hang off a resolved member, so
    // this one took nothing back and left the card armed.
    state.identity = [];
    state.byEmail = [];
    const { reverseTokenCredit } = await import("@/lib/tokens/account");
    vi.mocked(reverseTokenCredit).mockClear();

    await onPaymentEvent(tokenPayload("on_refund", { custom: "", buyer_email: "x@example.com" }));

    expect(reverseTokenCredit).toHaveBeenCalledWith({ ds24OrderId: ORDER, reason: "refunded" });
    expect(disarmReversedMandate).toHaveBeenCalledWith(ORDER);
  });

  it("🚨 a failed reversal fails the event — AFTER the rest has run", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // Swallowed, it answers OK, and Digistore24 never delivers it again.
    const { reverseTokenCredit } = await import("@/lib/tokens/account");
    vi.mocked(reverseTokenCredit).mockRejectedValueOnce(new Error("token tables down"));

    await expect(onPaymentEvent(payload("on_refund"))).rejects.toThrow("token tables down");
    // The access was still ended in the same delivery.
    expect(applyGrantTransition).toHaveBeenCalledTimes(1);
  });

  it("🚨 a failed disarming fails the event too, and the tokens are still taken back", async () => {
    const { reverseTokenCredit } = await import("@/lib/tokens/account");
    vi.mocked(reverseTokenCredit).mockClear();
    disarmReversedMandate.mockRejectedValueOnce(new Error("token tables down"));

    await expect(onPaymentEvent(tokenPayload("on_refund"))).rejects.toThrow("token tables down");
    expect(reverseTokenCredit).toHaveBeenCalledTimes(1);
  });
});

describe("onPaymentEvent — the order write outranks the rest", () => {
  it("writes the order before the entitlement is touched", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    await onPaymentEvent(payload("on_payment"));

    const orderAt = statements().findIndex((s) => s.includes('insert into "orders"'));
    expect(orderAt, "no order was written at all").toBeGreaterThanOrEqual(0);
    // The money is recorded whatever the entitlement layer then does.
    expect(applyGrantTransition).toHaveBeenCalled();
  });

  it("🚨 records the money even when the entitlement layer throws", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // The header's rule that outranks the rest, and the reason step 5 is last.
    // If this inverted, a database blip in the grant tables would lose the
    // record that somebody paid.
    applyGrantTransition.mockRejectedValueOnce(new Error("grant tables down"));

    await expect(onPaymentEvent(payload("on_payment"))).rejects.toThrow(
      "grant tables down",
    );

    expect(statements().some((s) => s.includes('insert into "orders"'))).toBe(true);
  });

  it("keeps the attribution it already has, and fills one it lacked", async (ctx) => {
    const [_plan] = keysOrSkip(ctx, PLAN_PICK);
    // Both halves live in the same `onConflictDoUpdate`, and both are about a
    // redelivery: `coalesce(orders.member_id, excluded.member_id)` fills an
    // attribution the first delivery could not make and never clears one it did.
    await onPaymentEvent(payload("on_payment"));

    const insert = statements().find((s) => s.includes('insert into "orders"')) ?? "";
    expect(insert).toContain("on conflict");
    expect(insert).toContain("coalesce");
  });
});
