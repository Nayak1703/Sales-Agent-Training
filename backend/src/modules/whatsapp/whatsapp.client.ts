import axios from "axios";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

const GRAPH_BASE = "https://graph.facebook.com/v20.0";

function ensureCreds() {
  if (!env.WHATSAPP_PHONE_ID || !env.WHATSAPP_TOKEN) {
    throw new Error("WHATSAPP_PHONE_ID + WHATSAPP_TOKEN are not configured.");
  }
}

/**
 * Strip a leading "+" — Meta's WhatsApp Cloud API takes the phone number
 * as digits only (e.g. "919876543210"), not E.164 ("+919876543210").
 * Internally we always store E.164 with the leading +.
 */
function toMetaPhone(phone: string): string {
  return phone.startsWith("+") ? phone.slice(1) : phone;
}

/**
 * Send a free-form text message. Only valid INSIDE the 24-hour customer-
 * service window (i.e. the user must have messaged us first within 24h).
 *
 * Outside that window, you must use sendApprovedTemplate instead.
 *
 * Dev mode (no Meta creds set) → log to backend, no API call. This way the
 * RAG worker can still flow end-to-end against ngrok-less local testing.
 */
export async function sendText(toE164: string, body: string): Promise<void> {
  if (!env.WHATSAPP_PHONE_ID || !env.WHATSAPP_TOKEN) {
    logger.info(
      { to: toE164, body, channel: "console-fallback" },
      "📱 WhatsApp text (no Meta creds — log only)",
    );
    return;
  }

  await callWithRetry(async () => {
    await axios.post(
      `${GRAPH_BASE}/${env.WHATSAPP_PHONE_ID}/messages`,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toMetaPhone(toE164),
        type: "text",
        text: { body, preview_url: false },
      },
      {
        headers: {
          Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 10_000,
      },
    );
    logger.info({ to: toE164, len: body.length }, "📱 WhatsApp text sent");
  });
}

/**
 * Send an approved utility template (used for the "Ping me" first-touch
 * message that opens the 24-hour conversation window).
 *
 * Template name and one body parameter are baked in for the MVP. Phase 2
 * could make this generic.
 */
export async function sendApprovedTemplate(
  toE164: string,
  opts: { templateName: string; languageCode?: string; bodyParams?: string[] },
): Promise<void> {
  ensureCreds();

  const components: unknown[] = [];
  if (opts.bodyParams && opts.bodyParams.length > 0) {
    components.push({
      type: "body",
      parameters: opts.bodyParams.map((text) => ({ type: "text", text })),
    });
  }

  await callWithRetry(async () => {
    await axios.post(
      `${GRAPH_BASE}/${env.WHATSAPP_PHONE_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to: toMetaPhone(toE164),
        type: "template",
        template: {
          name: opts.templateName,
          language: { code: opts.languageCode ?? "en" },
          ...(components.length ? { components } : {}),
        },
      },
      {
        headers: {
          Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 10_000,
      },
    );
    logger.info(
      { to: toE164, template: opts.templateName },
      "📱 WhatsApp template sent",
    );
  });
}

async function callWithRetry<T>(fn: () => Promise<T>, attempt = 1): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const e = err as {
      response?: { status: number; data?: unknown };
      code?: string;
    };
    const status = e.response?.status ?? 0;
    const retryable =
      status === 429 ||
      (status >= 500 && status < 600) ||
      e.code === "ETIMEDOUT" ||
      e.code === "ECONNRESET";

    if (!retryable || attempt >= 3) {
      logger.error(
        { status, data: e.response?.data, attempt },
        "WhatsApp send failed",
      );
      throw err;
    }
    const delay = Math.pow(3, attempt - 1) * 300; // 300, 900, 2700
    logger.warn({ attempt, delay, status }, "WhatsApp send retry");
    await new Promise((r) => setTimeout(r, delay));
    return callWithRetry(fn, attempt + 1);
  }
}
