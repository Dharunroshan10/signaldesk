export interface SegmentRule {
  field: string;
  operator:
    | "equals"
    | "not_equals"
    | "contains"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "in"
    | "has_tag"
    | "not_has_tag"
    | "exists";
  value: string;
}

export interface EvaluatableUser {
  id: string;
  externalId: string;
  email: string | null;
  name: string | null;
  source: string;
  plan: string;
  billingStatus: string;
  mrrCents: number;
  credits: number | null;
  tagsJson: string;
  attributesJson: string;
  lastActiveAt: Date | string | null;
}

export function parseJsonSafe<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function parseTags(tagsJson: string | null | undefined): string[] {
  const parsed = parseJsonSafe<unknown>(tagsJson, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((t) => String(t).trim()).filter(Boolean);
}

export function parseAttributes(
  attributesJson: string | null | undefined
): Record<string, unknown> {
  const parsed = parseJsonSafe<unknown>(attributesJson, {});
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    return parsed as Record<string, unknown>;
  }
  return {};
}

function getFieldValue(user: EvaluatableUser, field: string): unknown {
  if (field.startsWith("attr.")) {
    const key = field.slice(5);
    const attrs = parseAttributes(user.attributesJson);
    return attrs[key];
  }

  switch (field) {
    case "plan":
      return user.plan;
    case "billingStatus":
      return user.billingStatus;
    case "source":
      return user.source;
    case "email":
      return user.email;
    case "name":
      return user.name;
    case "externalId":
      return user.externalId;
    case "credits":
      return user.credits;
    case "mrrCents":
      return user.mrrCents;
    case "tag":
    case "tags":
      return parseTags(user.tagsJson);
    case "lastActiveDaysAgo": {
      if (!user.lastActiveAt) return null;
      const dt =
        user.lastActiveAt instanceof Date
          ? user.lastActiveAt
          : new Date(user.lastActiveAt);
      if (Number.isNaN(dt.getTime())) return null;
      const diffMs = Date.now() - dt.getTime();
      return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }
    default: {
      const attrs = parseAttributes(user.attributesJson);
      return attrs[field];
    }
  }
}

export function evaluateRule(user: EvaluatableUser, rule: SegmentRule): boolean {
  const raw = getFieldValue(user, rule.field);
  const target = (rule.value ?? "").trim();

  switch (rule.operator) {
    case "exists":
      if (Array.isArray(raw)) return raw.length > 0;
      return raw !== null && raw !== undefined && String(raw).trim() !== "";

    case "has_tag": {
      const tags = parseTags(user.tagsJson).map((t) => t.toLowerCase());
      return tags.includes(target.toLowerCase());
    }

    case "not_has_tag": {
      const tags = parseTags(user.tagsJson).map((t) => t.toLowerCase());
      return !tags.includes(target.toLowerCase());
    }

    case "equals": {
      if (raw === null || raw === undefined) return false;
      if (typeof raw === "number") {
        const n = Number(target);
        return !Number.isNaN(n) && raw === n;
      }
      if (typeof raw === "boolean") {
        return String(raw).toLowerCase() === target.toLowerCase();
      }
      return String(raw).toLowerCase() === target.toLowerCase();
    }

    case "not_equals": {
      if (raw === null || raw === undefined) return target !== "";
      if (typeof raw === "number") {
        const n = Number(target);
        return Number.isNaN(n) || raw !== n;
      }
      return String(raw).toLowerCase() !== target.toLowerCase();
    }

    case "contains": {
      if (raw === null || raw === undefined) return false;
      if (Array.isArray(raw)) {
        return raw.some((item) =>
          String(item).toLowerCase().includes(target.toLowerCase())
        );
      }
      return String(raw).toLowerCase().includes(target.toLowerCase());
    }

    case "in": {
      if (raw === null || raw === undefined) return false;
      const list = target
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      return list.includes(String(raw).toLowerCase());
    }

    case "gt": {
      if (raw === null || raw === undefined || raw === "") return false;
      const left = Number(raw);
      const right = Number(target);
      return !Number.isNaN(left) && !Number.isNaN(right) && left > right;
    }

    case "gte": {
      if (raw === null || raw === undefined || raw === "") return false;
      const left = Number(raw);
      const right = Number(target);
      return !Number.isNaN(left) && !Number.isNaN(right) && left >= right;
    }

    case "lt": {
      if (raw === null || raw === undefined || raw === "") return false;
      const left = Number(raw);
      const right = Number(target);
      return !Number.isNaN(left) && !Number.isNaN(right) && left < right;
    }

    case "lte": {
      if (raw === null || raw === undefined || raw === "") return false;
      const left = Number(raw);
      const right = Number(target);
      return !Number.isNaN(left) && !Number.isNaN(right) && left <= right;
    }

    default:
      return false;
  }
}

export function evaluateSegment(
  user: EvaluatableUser,
  matchType: "all" | "any" | string,
  rules: SegmentRule[]
): boolean {
  if (!rules || rules.length === 0) return true;
  if (matchType === "any") {
    return rules.some((rule) => evaluateRule(user, rule));
  }
  return rules.every((rule) => evaluateRule(user, rule));
}

export function filterUsersBySegment<T extends EvaluatableUser>(
  users: T[],
  segment: { matchType: string; rulesJson: string }
): T[] {
  const rules = parseJsonSafe<SegmentRule[]>(segment.rulesJson, []);
  return users.filter((u) => evaluateSegment(u, segment.matchType, rules));
}

export const SEGMENT_FIELD_OPTIONS = [
  { value: "plan", label: "Plan" },
  { value: "billingStatus", label: "Billing status" },
  { value: "source", label: "Backend source" },
  { value: "credits", label: "Credits" },
  { value: "mrrCents", label: "MRR (cents)" },
  { value: "tag", label: "Tag" },
  { value: "lastActiveDaysAgo", label: "Last active (days ago)" },
  { value: "email", label: "Email" },
  { value: "name", label: "Name" },
] as const;

export const SEGMENT_OPERATOR_OPTIONS = [
  { value: "equals", label: "equals" },
  { value: "not_equals", label: "does not equal" },
  { value: "contains", label: "contains" },
  { value: "in", label: "is one of (comma-separated)" },
  { value: "gt", label: "is greater than" },
  { value: "gte", label: "is at least" },
  { value: "lt", label: "is less than" },
  { value: "lte", label: "is at most" },
  { value: "has_tag", label: "has tag" },
  { value: "not_has_tag", label: "does not have tag" },
  { value: "exists", label: "exists" },
] as const;
