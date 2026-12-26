import { ContactFooter, ContactHeader } from "../../../contact/ContactChrome";
import { AdminMetricsPage } from "../../../admin/AdminMetricsPage";
import { sampleMetrics } from "../../../admin/sample";

// Preview has no access to GA4, so it shows invented numbers for reviewing the layout.
const isPreview = Boolean(process.env.CF_PAGES_BRANCH) && process.env.CF_PAGES_BRANCH !== "main";

export default function AdminPage() {
  return (
    <div id="admin-top">
      <ContactHeader page="admin" />
      <AdminMetricsPage sample={isPreview ? sampleMetrics(new Date()) : undefined} />
      <ContactFooter page="admin" />
    </div>
  );
}
