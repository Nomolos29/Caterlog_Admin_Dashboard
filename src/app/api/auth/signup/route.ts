import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Public signup is disabled on the Admin Control Plane. Contact a Super Admin to provision an account.",
    },
    { status: 403 }
  );
}
