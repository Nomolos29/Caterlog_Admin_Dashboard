/**
 * KYC Identity Verification Client (Dojah / Prembly) for CAC, BVN, NIN checks.
 */

export async function verifyBusinessIdentity(params: {
  cacNumber?: string | null;
  bvn?: string | null;
  nin?: string | null;
}): Promise<{
  ok: boolean;
  configured: boolean;
  cacVerified?: boolean;
  bvnVerified?: boolean;
  ninVerified?: boolean;
  providerRef?: string;
  details?: Record<string, unknown>;
  error?: string;
}> {
  const dojahAppId = process.env.DOJAH_APP_ID;
  const dojahSecret = process.env.DOJAH_SECRET_KEY;
  const baseUrl = (process.env.DOJAH_BASE_URL || "https://api.dojah.io").replace(/\/$/, "");

  if (!dojahAppId || !dojahSecret) {
    return {
      ok: false,
      configured: false,
      error: "DOJAH_APP_ID / DOJAH_SECRET_KEY not configured for automated KYC lookup.",
    };
  }

  const headers = {
    AppId: dojahAppId,
    Authorization: dojahSecret,
  };

  try {
    const details: Record<string, unknown> = {};
    let cacVerified = false;
    let bvnVerified = false;
    let ninVerified = false;

    if (params.cacNumber) {
      const rc = params.cacNumber.replace(/^(RC|BN)/i, "").trim();
      const res = await fetch(
        `${baseUrl}/api/v1/kyc/cac?rc_number=${encodeURIComponent(rc)}&company_type=COMPANY`,
        { headers, cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json?.entity) {
        cacVerified = true;
        details.cac = json.entity;
      }
    }

    if (params.bvn) {
      const res = await fetch(
        `${baseUrl}/api/v1/kyc/bvn/basic?bvn=${encodeURIComponent(params.bvn)}`,
        { headers, cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json?.entity) {
        bvnVerified = true;
        details.bvn = {
          firstName: json.entity.first_name,
          lastName: json.entity.last_name,
        };
      }
    }

    if (params.nin) {
      const res = await fetch(
        `${baseUrl}/api/v1/kyc/nin?nin=${encodeURIComponent(params.nin)}`,
        { headers, cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json?.entity) {
        ninVerified = true;
        details.nin = {
          firstName: json.entity.first_name,
          lastName: json.entity.last_name,
        };
      }
    }

    return {
      ok: true,
      configured: true,
      cacVerified,
      bvnVerified,
      ninVerified,
      providerRef: `DOJAH-${Date.now()}`,
      details,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "KYC provider request failed",
    };
  }
}
