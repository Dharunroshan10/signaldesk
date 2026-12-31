import nodemailer from "nodemailer";
import { parseJsonSafe } from "./segments";

export interface EmailSendParams {
  provider: string; // sandbox | resend | smtp
  from: string;
  configJson: string;
  to: string;
  subject: string;
  body: string;
  category: string;
  actionUrl?: string | null;
}

export interface EmailSendResult {
  status: "delivered" | "sandbox_captured" | "failed";
  providerMessageId?: string;
  errorMessage?: string;
  html: string;
  text: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildEmailHtml(params: {
  title: string;
  body: string;
  category: string;
  actionUrl?: string | null;
  workspaceName?: string;
}): { html: string; text: string } {
  const safeTitle = escapeHtml(params.title);
  const safeBody = escapeHtml(params.body).replace(/\n/g, "<br/>");
  const safeCategory = escapeHtml(params.category);
  const safeBrand = escapeHtml(params.workspaceName ?? "SignalDesk");
  const safeUrl =
    params.actionUrl && /^https?:\/\//i.test(params.actionUrl)
      ? escapeHtml(params.actionUrl)
      : params.actionUrl && params.actionUrl.startsWith("/")
      ? escapeHtml(params.actionUrl)
      : null;

  const cta = safeUrl
    ? `<p style="margin:24px 0 0;"><a href="${safeUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#3c5ce5;color:#ffffff;text-decoration:none;font-weight:500;font-size:14px;">Open details</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${safeTitle}</title></head>
<body style="margin:0;padding:32px 16px;background:#f4f6fa;color:#181c24;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e1e5ed;border-radius:12px;padding:28px;box-shadow:0 1px 3px rgba(15,23,42,0.05);">
    <p style="margin:0 0 12px;font-size:13px;color:#5c6678;font-weight:500;">${safeBrand} · ${safeCategory}</p>
    <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:600;color:#181c24;">${safeTitle}</h1>
    <p style="margin:0;font-size:15px;line-height:1.6;color:#465063;">${safeBody}</p>
    ${cta}
    <hr style="border:0;border-top:1px solid #e9edf3;margin:28px 0 16px;"/>
    <p style="margin:0;font-size:12px;color:#717c8f;">You received this ${safeCategory} notification from ${safeBrand}. Manage your notification preferences inside the app bell.</p>
  </div>
</body>
</html>`;

  const text = `${params.title}\n\n${params.body}${safeUrl ? `\n\nLink: ${params.actionUrl}` : ""}\n\n— ${params.workspaceName ?? "SignalDesk"} (${params.category})`;
  return { html, text };
}

export async function sendEmail(
  params: EmailSendParams & { workspaceName?: string }
): Promise<EmailSendResult> {
  const { html, text } = buildEmailHtml({
    title: params.subject,
    body: params.body,
    category: params.category,
    actionUrl: params.actionUrl,
    workspaceName: params.workspaceName,
  });

  if (!params.to || !params.to.includes("@")) {
    return {
      status: "failed",
      errorMessage: "Recipient has no valid email address",
      html,
      text,
    };
  }

  const provider = params.provider || "sandbox";
  const config = parseJsonSafe<Record<string, unknown>>(params.configJson, {});

  if (provider === "sandbox") {
    return {
      status: "sandbox_captured",
      providerMessageId: `sbx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      html,
      text,
    };
  }

  if (provider === "resend") {
    const apiKey = String(config.resendApiKey ?? process.env.RESEND_API_KEY ?? "").trim();
    if (!apiKey) {
      return {
        status: "failed",
        errorMessage: "Resend API key is missing in Settings",
        html,
        text,
      };
    }

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: params.from,
          to: [params.to],
          subject: params.subject,
          html,
          text,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        error?: { message?: string };
      };
      if (!response.ok) {
        return {
          status: "failed",
          errorMessage:
            data.message || data.error?.message || `Resend returned HTTP ${response.status}`,
          html,
          text,
        };
      }
      return {
        status: "delivered",
        providerMessageId: data.id,
        html,
        text,
      };
    } catch (err) {
      return {
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "Resend request failed",
        html,
        text,
      };
    }
  }

  if (provider === "smtp") {
    const host = String(config.smtpHost ?? "").trim();
    const port = Number(config.smtpPort ?? 587);
    const user = String(config.smtpUser ?? "").trim();
    const pass = String(config.smtpPass ?? "");
    const secure = Boolean(config.smtpSecure ?? port === 465);

    if (!host) {
      return {
        status: "failed",
        errorMessage: "SMTP host is missing in Settings",
        html,
        text,
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user ? { user, pass } : undefined,
      });
      const info = await transporter.sendMail({
        from: params.from,
        to: params.to,
        subject: params.subject,
        html,
        text,
      });
      return {
        status: "delivered",
        providerMessageId: info.messageId,
        html,
        text,
      };
    } catch (err) {
      return {
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "SMTP delivery failed",
        html,
        text,
      };
    }
  }

  return {
    status: "failed",
    errorMessage: `Unknown email provider: ${provider}`,
    html,
    text,
  };
}
