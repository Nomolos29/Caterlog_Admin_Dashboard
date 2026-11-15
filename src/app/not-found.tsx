import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] px-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-3 max-w-md w-full">
        <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          404
        </div>
        <h1 className="text-xl font-bold text-slate-900">Page Not Found</h1>
        <p className="text-sm text-slate-500">
          The requested Control Plane route does not exist.
        </p>
        <Link
          href="/admin"
          className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          Return to Overview
        </Link>
      </div>
    </div>
  );
}
