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

/**
 * Meta WhatsApp Business Cloud API — Block Users endpoint.
 * Note: Meta only permits blocking users who messaged the business number in the last 24h.
 */
export async function blockWhatsAppUserOnMeta(params: {
  phoneId: string;
  userPhone: string;
}): Promise<{ ok: boolean; configured: boolean; error?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_SYSTEM_USER_TOKEN;
  if (!token || !params.phoneId) {
    return {
      ok: false,
      configured: false,
      error: "Meta WhatsApp token or Phone Number ID not configured — enforced in Caterlog blocklist only.",
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneId)}/block_users`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          block_users: [{ user: params.userPhone }],
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        error: json?.error?.message || `Meta block_users failed (HTTP ${res.status})`,
      };
    }
    return { ok: true, configured: true };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Network error reaching Meta block_users",
    };
  }
}

export async function unblockWhatsAppUserOnMeta(params: {
  phoneId: string;
  userPhone: string;
}): Promise<{ ok: boolean; configured: boolean; error?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_SYSTEM_USER_TOKEN;
  if (!token || !params.phoneId) {
    return { ok: false, configured: false };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneId)}/block_users`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          block_users: [{ user: params.userPhone }],
        }),
      }
    );
    return { ok: res.ok, configured: true };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Meta unblock error",
    };
  }
}
