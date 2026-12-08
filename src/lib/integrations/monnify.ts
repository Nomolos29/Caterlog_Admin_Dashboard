/**
 * Monnify Payment, Disbursement, Refund & Bank Resolution Client.
 * Executes real Monnify REST API calls when MONNIFY_API_KEY + MONNIFY_SECRET_KEY
 * are configured, and returns transparent configuration diagnostics otherwise.
 */

const MONNIFY_BASE_URL = (
  process.env.MONNIFY_BASE_URL || "https://sandbox.monnify.com"
).replace(/\/$/, "");

export function isMonnifyConfigured(): boolean {
  return Boolean(process.env.MONNIFY_API_KEY && process.env.MONNIFY_SECRET_KEY);
}

async function getMonnifyAccessToken(): Promise<
  { ok: true; token: string } | { ok: false; error: string }
> {
  const apiKey = process.env.MONNIFY_API_KEY;
  const secretKey = process.env.MONNIFY_SECRET_KEY;
  if (!apiKey || !secretKey) {
    return {
      ok: false,
      error: "MONNIFY_API_KEY or MONNIFY_SECRET_KEY is not configured in environment.",
    };
  }

  try {
    const basic = Buffer.from(`${apiKey}:${secretKey}`).toString("base64");
    const res = await fetch(`${MONNIFY_BASE_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { Authorization: `Basic ${basic}` },
      cache: "no-store",
    });
    const json = await res.json();
    const token = json?.responseBody?.accessToken;
    if (!res.ok || !token) {
      return {
        ok: false,
        error: json?.responseMessage || `Monnify auth failed (HTTP ${res.status})`,
      };
    }
    return { ok: true, token };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error reaching Monnify",
    };
  }
}

export async function verifyMonnifyTransaction(transactionReference: string): Promise<{
  ok: boolean;
  configured: boolean;
  paymentStatus?: string;
  amountPaid?: number;
  raw?: unknown;
  error?: string;
}> {
  if (!isMonnifyConfigured()) {
    return {
      ok: false,
      configured: false,
      error: "Monnify credentials not configured",
    };
  }
  const auth = await getMonnifyAccessToken();
  if (!auth.ok) return { ok: false, configured: true, error: auth.error };

  try {
    const res = await fetch(
      `${MONNIFY_BASE_URL}/api/v2/transactions/${encodeURIComponent(transactionReference)}`,
      {
        headers: { Authorization: `Bearer ${auth.token}` },
        cache: "no-store",
      }
    );
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        raw: json,
        error: json?.responseMessage || `Monnify query failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      configured: true,
      paymentStatus: json?.responseBody?.paymentStatus,
      amountPaid: json?.responseBody?.amountPaid,
      raw: json?.responseBody,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Monnify verification error",
    };
  }
}

export async function initiateMonnifyDisbursement(params: {
  amountNaira: number;
  reference: string;
  narration: string;
  destinationBankCode: string;
  destinationAccountNumber: string;
  sourceAccountNumber?: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  providerReference?: string;
  status?: string;
  raw?: unknown;
  error?: string;
}> {
  if (!isMonnifyConfigured()) {
    return {
      ok: false,
      configured: false,
      error: "Monnify credentials not configured — cannot execute live bank disbursement.",
    };
  }

  const sourceAcc =
    params.sourceAccountNumber || process.env.MONNIFY_WALLET_ACCOUNT_NUMBER;
  if (!sourceAcc) {
    return {
      ok: false,
      configured: false,
      error: "MONNIFY_WALLET_ACCOUNT_NUMBER is not configured.",
    };
  }

  const auth = await getMonnifyAccessToken();
  if (!auth.ok) return { ok: false, configured: true, error: auth.error };

  try {
    const res = await fetch(`${MONNIFY_BASE_URL}/api/v2/disbursements/single`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: Number(params.amountNaira.toFixed(2)),
        reference: params.reference,
        narration: params.narration.slice(0, 100),
        destinationBankCode: params.destinationBankCode,
        destinationAccountNumber: params.destinationAccountNumber,
        currency: "NGN",
        sourceAccountNumber: sourceAcc,
      }),
    });
    const json = await res.json();
    if (!res.ok || json?.requestSuccessful === false) {
      return {
        ok: false,
        configured: true,
        raw: json,
        error: json?.responseMessage || `Monnify disbursement failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      configured: true,
      providerReference: json?.responseBody?.reference || params.reference,
      status: json?.responseBody?.status || "PENDING_AUTHORIZATION",
      raw: json?.responseBody,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Monnify disbursement network error",
    };
  }
}

export async function initiateMonnifyRefund(params: {
  transactionReference: string;
  refundReference: string;
  refundAmountNaira: number;
  refundReason: string;
  customerNote?: string;
  destinationAccountNumber?: string;
  destinationAccountBankCode?: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  providerRefundRef?: string;
  status?: string;
  raw?: unknown;
  error?: string;
}> {
  if (!isMonnifyConfigured()) {
    return {
      ok: false,
      configured: false,
      error: "Monnify credentials not configured — refund recorded in DB only.",
    };
  }

  const auth = await getMonnifyAccessToken();
  if (!auth.ok) return { ok: false, configured: true, error: auth.error };

  try {
    const res = await fetch(`${MONNIFY_BASE_URL}/api/v1/refunds/initiate-refund`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transactionReference: params.transactionReference,
        refundReference: params.refundReference,
        refundAmount: Number(params.refundAmountNaira.toFixed(2)),
        refundReason: params.refundReason.slice(0, 120),
        customerNote: (params.customerNote || params.refundReason).slice(0, 120),
        ...(params.destinationAccountNumber && params.destinationAccountBankCode
          ? {
              destinationAccountNumber: params.destinationAccountNumber,
              destinationAccountBankCode: params.destinationAccountBankCode,
            }
          : {}),
      }),
    });
    const json = await res.json();
    if (!res.ok || json?.requestSuccessful === false) {
      return {
        ok: false,
        configured: true,
        raw: json,
        error: json?.responseMessage || `Monnify refund failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      configured: true,
      providerRefundRef: json?.responseBody?.refundReference || params.refundReference,
      status: json?.responseBody?.refundStatus || "PENDING",
      raw: json?.responseBody,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Monnify refund network error",
    };
  }
}

export async function resolveBankAccount(params: {
  accountNumber: string;
  bankCode: string;
}): Promise<{
  ok: boolean;
  configured: boolean;
  accountName?: string;
  error?: string;
}> {
  if (!isMonnifyConfigured()) {
    return { ok: false, configured: false, error: "Monnify credentials not configured" };
  }
  const auth = await getMonnifyAccessToken();
  if (!auth.ok) return { ok: false, configured: true, error: auth.error };

  try {
    const url = `${MONNIFY_BASE_URL}/api/v1/disbursements/account/validate?accountNumber=${encodeURIComponent(
      params.accountNumber
    )}&bankCode=${encodeURIComponent(params.bankCode)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${auth.token}` },
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok || !json?.responseBody?.accountName) {
      return {
        ok: false,
        configured: true,
        error: json?.responseMessage || "Bank account resolution failed",
      };
    }
    return {
      ok: true,
      configured: true,
      accountName: json.responseBody.accountName,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Bank resolution error",
    };
  }
}
