/**
 * Meta WhatsApp Business Cloud API Health & Messaging Client.
 */

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v20.0";

export async function pingWhatsAppPhoneNumber(phoneId: string): Promise<{
  ok: boolean;
  configured: boolean;
  status: "CONNECTED" | "TOKEN_EXPIRED" | "PENDING_SETUP" | "DISCONNECTED";
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  messagingLimitTier?: string;
  error?: string;
}> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_SYSTEM_USER_TOKEN;
  if (!phoneId) {
    return {
      ok: false,
      configured: Boolean(token),
      status: "PENDING_SETUP",
      error: "No WhatsApp Phone Number ID linked to this vendor.",
    };
  }

  if (!token) {
    return {
      ok: false,
      configured: false,
      status: "PENDING_SETUP",
      error: "WHATSAPP_ACCESS_TOKEN / META_SYSTEM_USER_TOKEN not configured.",
    };
  }

  try {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
      phoneId
    )}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = await res.json();

    if (!res.ok) {
      const code = json?.error?.code;
      const isAuthErr = res.status === 401 || code === 190 || code === 102;
      return {
        ok: false,
        configured: true,
        status: isAuthErr ? "TOKEN_EXPIRED" : "DISCONNECTED",
        error: json?.error?.message || `Meta Graph API returned HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      configured: true,
      status: "CONNECTED",
      displayPhoneNumber: json.display_phone_number,
      verifiedName: json.verified_name,
      qualityRating: json.quality_rating,
      messagingLimitTier: json.messaging_limit_tier,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      status: "DISCONNECTED",
      error: err instanceof Error ? err.message : "Network error reaching Meta Graph API",
    };
  }
}
