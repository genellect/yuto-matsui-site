import Script from "next/script";
import { COMPASS_PARENT_GA_MEASUREMENT_ID, site } from "../../site";
import { linkerReadyAfterAnalytics } from "./LinkerUrlCleanup";

/**
 * GA4 runs only for visitors of the production host. Browsers driven by
 * automation (navigator.webdriver) and Preview/local hosts never run the tag,
 * so tests and previews are not counted as visitors.
 */
export function PortfolioAnalytics({ id }: Readonly<{ id: string }>) {
  const measurementId = COMPASS_PARENT_GA_MEASUREMENT_ID;
  return (
    <Script id={id} strategy="afterInteractive">
      {`(function () {
if (navigator.webdriver || location.hostname !== ${JSON.stringify(new URL(site.origin).hostname)}) return;
window.dataLayer = window.dataLayer || [];
window.gtag = function () { window.dataLayer.push(arguments); };
gtag('js', new Date());
gtag('config', '${measurementId}');
${linkerReadyAfterAnalytics(measurementId)}
var tag = document.createElement('script');
tag.async = true;
tag.src = 'https://www.googletagmanager.com/gtag/js?id=${measurementId}';
document.head.appendChild(tag);
})();`}
    </Script>
  );
}
