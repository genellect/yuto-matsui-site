import Script from "next/script";
import { COMPASS_PARENT_GA_MEASUREMENT_ID, site } from "../../site";
import { linkerReadyAfterAnalytics } from "./LinkerUrlCleanup";

/**
 * GA4 runs only for visitors of the production host. Browsers driven by
 * automation (navigator.webdriver) and Preview/local hosts never run the tag,
 * so tests and previews are not counted as visitors. The owner opens
 * /?measure=off once per browser to leave the count, and /?measure=on to return;
 * the notice reads the stored value back, so it never confirms a failed change.
 */
export function PortfolioAnalytics({ id }: Readonly<{ id: string }>) {
  const measurementId = COMPASS_PARENT_GA_MEASUREMENT_ID;
  return (
    <Script id={id} strategy="afterInteractive">
      {`(function () {
if (navigator.webdriver || location.hostname !== ${JSON.stringify(new URL(site.origin).hostname)}) return;
var choice = new URLSearchParams(location.search).get('measure'), stored = null;
try {
  if (choice === 'off') localStorage.setItem('measure', 'off');
  if (choice === 'on') localStorage.removeItem('measure');
  stored = localStorage.getItem('measure');
} catch (error) {}
if (choice === 'off') alert(stored === 'off' ? 'このブラウザーを計測から外しました。' : '設定を保存できませんでした。このブラウザーは計測されます。');
if (choice === 'on' && stored !== 'off') alert('このブラウザーを計測に戻しました。');
if (choice === 'off' || stored === 'off') return;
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
