/**
 * Courier Dispatch & Tracking Integration Client (Shipbubble / Kwik / GIGL).
 * Calls real courier APIs when provider keys are configured in env.
 */

export async function dispatchCourierShipment(params: {
  provider: string;
  orderShortCode: string;
  pickupAddress: string;
  deliveryAddress: string;
  recipientPhone: string;
  recipientName: string;
  vendorName: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  waybillNumber?: string;
  trackingUrl?: string;
  raw?: unknown;
  error?: string;
}> {
  const provider = params.provider.toUpperCase();

  if (provider === "SHIPBUBBLE") {
    const apiKey = process.env.SHIPBUBBLE_API_KEY;
    if (!apiKey) {
      return {
        ok: false,
        configured: false,
        error: "SHIPBUBBLE_API_KEY not configured — saved manual dispatch in DB only.",
      };
    }
    try {
      const res = await fetch("https://api.shipbubble.com/v1/shipping/labels", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_token: params.orderShortCode,
          service_code: "express",
          pickup_address: params.pickupAddress,
          delivery_address: params.deliveryAddress,
          receiver_name: params.recipientName,
          receiver_phone: params.recipientPhone,
        }),
      });
      const json = await res.json();
      if (!res.ok || json?.status === "error") {
        return {
          ok: false,
          configured: true,
          raw: json,
          error: json?.message || `Shipbubble dispatch failed (HTTP ${res.status})`,
        };
      }
      return {
        ok: true,
        configured: true,
        waybillNumber: json?.data?.order_id || json?.data?.tracking_code,
        trackingUrl: json?.data?.tracking_url,
        raw: json?.data,
      };
    } catch (err) {
      return {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : "Shipbubble network error",
      };
    }
  }

  return {
    ok: false,
    configured: false,
    error: `${provider} automated API key not configured — manual waybill/rider dispatch active.`,
  };
}
