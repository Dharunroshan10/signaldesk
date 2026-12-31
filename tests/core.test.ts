import { describe, expect, it } from "vitest";
import {
  signStripePayload,
  verifyHmacSignature,
  verifyStripeSignature,
} from "../src/lib/crypto";
import { isChannelAllowed, parsePreferences } from "../src/lib/preferences";
import {
  evaluateRule,
  evaluateSegment,
  type EvaluatableUser,
} from "../src/lib/segments";
import { renderTemplate } from "../src/lib/templates";
import crypto from "crypto";

const baseUser: EvaluatableUser = {
  id: "u1",
  externalId: "usr_01",
  email: "karthik@example.com",
  name: "Karthik",
  source: "supabase",
  plan: "pro",
  billingStatus: "active",
  mrrCents: 4900,
  credits: 120,
  tagsJson: JSON.stringify(["paid", "early-adopter"]),
  attributesJson: JSON.stringify({ company: "Kaveri Labs", seats: 5 }),
  lastActiveAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000), // 10 days ago
};

describe("segments evaluator", () => {
  it("evaluates string, numeric, tag, and custom attribute rules", () => {
    expect(evaluateRule(baseUser, { field: "plan", operator: "equals", value: "PRO" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "plan", operator: "not_equals", value: "free" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "email", operator: "contains", value: "@example.com" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "plan", operator: "in", value: "starter, pro, enterprise" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "mrrCents", operator: "gt", value: "1000" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "credits", operator: "lte", value: "120" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "credits", operator: "lt", value: "120" })).toBe(false);
    expect(evaluateRule(baseUser, { field: "tag", operator: "has_tag", value: "early-adopter" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "tag", operator: "not_has_tag", value: "churned" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "attr.company", operator: "equals", value: "Kaveri Labs" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "attr.seats", operator: "gte", value: "5" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "lastActiveDaysAgo", operator: "gt", value: "7" })).toBe(true);
    expect(evaluateRule(baseUser, { field: "email", operator: "exists", value: "" })).toBe(true);
  });

  it("supports AND (all) and OR (any) matching", () => {
    expect(
      evaluateSegment(baseUser, "all", [
        { field: "plan", operator: "equals", value: "pro" },
        { field: "billingStatus", operator: "equals", value: "active" },
      ])
    ).toBe(true);

    expect(
      evaluateSegment(baseUser, "all", [
        { field: "plan", operator: "equals", value: "pro" },
        { field: "billingStatus", operator: "equals", value: "past_due" },
      ])
    ).toBe(false);

    expect(
      evaluateSegment(baseUser, "any", [
        { field: "plan", operator: "equals", value: "enterprise" },
        { field: "tag", operator: "has_tag", value: "paid" },
      ])
    ).toBe(true);
  });
});

describe("template renderer", () => {
  it("interpolates user, custom attributes, event context, and fallbacks", () => {
    const out = renderTemplate(
      "Hi {{name}}, {{attr.company}} on {{plan}} ({{mrr}}) - {{event.job}} - {{missing|fallback}}",
      { user: baseUser, event: { job: "render-42" } }
    );
    expect(out).toBe("Hi Karthik, Kaveri Labs on pro (49.00) - render-42 - fallback");
  });
});

describe("preferences", () => {
  it("checks global channel and category opt-outs", () => {
    const prefs = parsePreferences(
      JSON.stringify({
        inApp: true,
        email: false,
        categories: { product: true, billing: true, system: true, marketing: false },
      })
    );
    expect(isChannelAllowed(prefs, "in_app", "product").allowed).toBe(true);
    expect(isChannelAllowed(prefs, "email", "product").allowed).toBe(false);
    expect(isChannelAllowed(prefs, "in_app", "marketing").allowed).toBe(false);
  });
});

describe("webhook crypto verification", () => {
  it("verifies HMAC-SHA256 and Stripe signatures", () => {
    const secret = "whsec_test_secret_123";
    const body = JSON.stringify({ hello: "world" });
    const sig = crypto.createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyHmacSignature(body, `sha256=${sig}`, secret)).toBe(true);
    expect(verifyHmacSignature(body, "sha256=deadbeef", secret)).toBe(false);

    const stripeHeader = signStripePayload(body, secret, 1700000000);
    expect(verifyStripeSignature(body, stripeHeader, secret)).toBe(true);
    expect(verifyStripeSignature(body, "t=1700000000,v1=invalid", secret)).toBe(false);
  });
});
