// Public configuration; no credentials belong in this file.
export const site = {
  origin: "https://yuto-matsui.com",
  japaneseUrl: "https://yuto-matsui.com/",
  englishPath: "/en/",
  englishUrl: "https://yuto-matsui.com/en/",
  compassOrigin: "https://compass-official.pages.dev",
  gaMeasurementId: "G-EHKJ8B8N0Y"
} as const;

export const FOUNDER_URL = site.japaneseUrl;
export const FOUNDER_EN_URL = site.englishUrl;
export const COMPASS_ORIGIN = site.compassOrigin;
export const COMPASS_PARENT_GA_MEASUREMENT_ID = site.gaMeasurementId;

/**
 * Google OAuth client of the admin page (docs/systems/analytics.md), used only to sign in. Public by
 * design: Google accepts it only from https://yuto-matsui.com, and only the owner gets a session.
 */
export const ADMIN_GOOGLE_CLIENT_ID = "397368163634-1udhk3vkha3o7tqrf0dk06i2316go7qm.apps.googleusercontent.com";
