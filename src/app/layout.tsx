import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Caterlog Control Plane — Super Admin",
  description:
    "Internal Super Admin Control Plane for Caterlog chat-first commerce infrastructure.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F4F6FA] text-slate-900">{children}</body>
    </html>
  );
}
