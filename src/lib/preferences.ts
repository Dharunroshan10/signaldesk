import { parseJsonSafe } from "./segments";

export interface UserPreferences {
  inApp: boolean;
  email: boolean;
  webPush: boolean;
  categories: {
    product: boolean;
    billing: boolean;
    system: boolean;
    marketing: boolean;
  };
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  inApp: true,
  email: true,
  webPush: true,
  categories: {
    product: true,
    billing: true,
    system: true,
    marketing: true,
  },
};

export function parsePreferences(json: string | null | undefined): UserPreferences {
  const raw = parseJsonSafe<Partial<UserPreferences>>(json, {});
  return {
    inApp: raw.inApp !== false,
    email: raw.email !== false,
    webPush: raw.webPush !== false,
    categories: {
      product: raw.categories?.product !== false,
      billing: raw.categories?.billing !== false,
      system: raw.categories?.system !== false,
      marketing: raw.categories?.marketing !== false,
    },
  };
}

export function isChannelAllowed(
  prefs: UserPreferences,
  channel: "in_app" | "email" | "web_push",
  category: string
): { allowed: boolean; reason?: string } {
  if (channel === "in_app" && !prefs.inApp) {
    return { allowed: false, reason: "User muted in-app notifications" };
  }
  if (channel === "email" && !prefs.email) {
    return { allowed: false, reason: "User muted email notifications" };
  }
  if (channel === "web_push" && !prefs.webPush) {
    return { allowed: false, reason: "User muted browser/phone push notifications" };
  }
  const cat = category as keyof UserPreferences["categories"];
  if (cat in prefs.categories && prefs.categories[cat] === false) {
    return {
      allowed: false,
      reason: `User muted ${category} notifications`,
    };
  }
  return { allowed: true };
}
