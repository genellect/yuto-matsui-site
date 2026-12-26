/**
 * Sends one GA4 event with no parameters. Does nothing where PortfolioAnalytics
 * did not start GA4 (automation, Preview, local, browsers left out of the count).
 */
export function trackEvent(name: "contact_submit") {
  (window as Window & { gtag?: (command: "event", name: string) => void }).gtag?.("event", name);
}
