import { parseAttributes, parseTags, type EvaluatableUser } from "./segments";

export interface TemplateContext {
  user?: Partial<EvaluatableUser> & {
    name?: string | null;
    email?: string | null;
    plan?: string;
    billingStatus?: string;
    credits?: number | null;
    mrrCents?: number;
    source?: string;
    externalId?: string;
  };
  event?: Record<string, unknown>;
}

function getNested(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function renderTemplate(
  template: string,
  context: TemplateContext
): string {
  if (!template) return "";
  const user = context.user ?? {};
  const attrs = parseAttributes(user.attributesJson ?? "{}");
  const tags = parseTags(user.tagsJson ?? "[]");
  const event = context.event ?? {};

  const lookup: Record<string, unknown> = {
    name: user.name ?? user.email?.split("@")[0] ?? "there",
    email: user.email ?? "",
    externalId: user.externalId ?? "",
    plan: user.plan ?? "free",
    billingStatus: user.billingStatus ?? "none",
    credits: user.credits ?? 0,
    mrrCents: user.mrrCents ?? 0,
    mrr: ((user.mrrCents ?? 0) / 100).toFixed(2),
    source: user.source ?? "api",
    tags: tags.join(", "),
    attr: attrs,
    event,
  };

  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)(?:\s*\|\s*([^}]+))?\s*\}\}/g, (_m, expr: string, fallback?: string) => {
    const val = getNested(lookup, expr.trim());
    if (val === undefined || val === null || val === "") {
      return fallback !== undefined ? fallback.trim() : "";
    }
    if (typeof val === "object") {
      return JSON.stringify(val);
    }
    return String(val);
  });
}
