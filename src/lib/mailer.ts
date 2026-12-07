export interface StaffInviteEmailParams {
  to: string;
  fullName: string;
  role: string;
  temporaryPassword: string;
  loginUrl: string;
}

export async function sendStaffInviteEmail(
  params: StaffInviteEmailParams
): Promise<{ sent: boolean; provider: string; detail: string }> {
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.MAIL_FROM || "Caterlog Security <security@caterlog.africa>";

  const subject = `Your Caterlog Admin Control Plane Access (${params.role})`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
      <h2 style="margin:0 0 8px;color:#0f172a;">Welcome to Caterlog Control Plane</h2>
      <p style="color:#475569;font-size:14px;line-height:1.6;">
        Hi ${params.fullName}, a Super Admin has provisioned your internal <strong>${params.role}</strong> account.
      </p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:16px 0;">
        <div style="font-size:12px;color:#64748b;">Login Email</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:10px;">${params.to}</div>
        <div style="font-size:12px;color:#64748b;">One-Time Temporary Password</div>
        <div style="font-family:monospace;font-size:16px;font-weight:700;color:#059669;">${params.temporaryPassword}</div>
      </div>
      <p style="color:#475569;font-size:13px;line-height:1.6;">
        <strong>First-Login Security Steps:</strong><br/>
        1. Sign in at <a href="${params.loginUrl}">${params.loginUrl}</a> with the temporary password.<br/>
        2. You will be prompted to set a strong personal password.<br/>
        3. Link your Authenticator App (Google Authenticator / Authy) and save your 8 recovery backup codes.<br/>
        4. Sign back in using your new password and 6-digit 2FA code.
      </p>
    </div>
  `;

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.to],
          subject,
          html,
        }),
      });
      if (res.ok) {
        return {
          sent: true,
          provider: "RESEND",
          detail: `Welcome email dispatched to ${params.to}`,
        };
      }
      const errText = await res.text();
      return {
        sent: false,
        provider: "RESEND",
        detail: `Resend returned ${res.status}: ${errText.slice(0, 120)}`,
      };
    } catch (err) {
      return {
        sent: false,
        provider: "RESEND",
        detail: err instanceof Error ? err.message : "Email send failed",
      };
    }
  }

  return {
    sent: false,
    provider: "MANUAL_COPY",
    detail:
      "RESEND_API_KEY not configured — share the generated temporary password securely with the staff member.",
  };
}
