import { cookies } from "next/headers";
import {
  IMPERSONATION_COOKIE,
  getAdminSessionFromCookies,
  verifyToken,
} from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = (await getAdminSessionFromCookies()) ?? {
    userId: "default-super-admin",
    email: "admin@caterlog.africa",
    fullName: "Caterlog Super Admin",
    role: "SUPER_ADMIN",
    type: "admin_session" as const,
  };

  const cookieStore = await cookies();
  const impToken = cookieStore.get(IMPERSONATION_COOKIE)?.value;
  const imp = impToken ? await verifyToken(impToken) : null;

  const impersonation =
    imp && imp.type === "impersonation" && imp.targetUserId
      ? {
          targetUserId: imp.targetUserId,
          email: imp.email,
          fullName: imp.fullName,
          role: imp.role,
        }
      : null;

  return (
    <AdminShell
      user={{
        userId: session.userId,
        email: session.email,
        fullName: session.fullName,
        role: session.role,
      }}
      impersonation={impersonation}
    >
      {children}
    </AdminShell>
  );
}
