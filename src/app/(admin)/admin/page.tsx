import { ContactFooter, ContactHeader } from "../../../contact/ContactChrome";
import { AdminMetricsPage } from "../../../admin/AdminMetricsPage";
import { ADMIN_GOOGLE_CLIENT_ID } from "../../../site";
import { sampleMetrics } from "../../../admin/sample";

// Google accepts sign-in from the production address only, so Preview shows invented numbers for reviewing the layout.
const isPreview = Boolean(process.env.CF_PAGES_BRANCH) && process.env.CF_PAGES_BRANCH !== "main";

export default function AdminPage() {
  return (
    <div id="admin-top">
      <AdminMetricsPage clientId={ADMIN_GOOGLE_CLIENT_ID} sample={isPreview ? sampleMetrics(new Date()) : undefined} header={<ContactHeader page="admin" />} footer={<ContactFooter page="admin" />} />
    </div>
  );
}
