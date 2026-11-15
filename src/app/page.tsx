import AdminLayout from "./admin/layout";
import AdminOverviewPage from "./admin/page";

export default function HomePage() {
  return (
    <AdminLayout>
      <AdminOverviewPage />
    </AdminLayout>
  );
}
