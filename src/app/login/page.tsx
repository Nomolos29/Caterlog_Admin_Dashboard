import { redirect } from "next/navigation";

export default function LoginPage() {
  // Login view temporarily disabled so /admin is directly accessible
  redirect("/admin");
}

/*
"use client";
... (login view commented out while building the Super Admin Dashboard)
*/
