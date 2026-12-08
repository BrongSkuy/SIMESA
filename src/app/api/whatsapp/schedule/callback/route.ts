import { handleCallback } from "@vercel/queue";
import type { ScheduleQueueMessage } from "@vercel/schedules";
import { WHATSAPP_SCHEDULE_TOPIC } from "@/lib/whatsapp";
import { verifyScheduleCallbackToken } from "@/lib/whatsapp-crypto";
import {
  activateScheduledBroadcastLogs,
  dispatchDailyAttendanceNotifications,
  getOrInitWhatsappSettings,
} from "@/lib/whatsapp-server";

interface WhatsappSchedulePayload {
  kind?: "SCHEDULED_DAILY" | "SCHEDULED_BROADCAST";
  logIds?: string[];
  callbackToken?: string;
}

export const POST = handleCallback<ScheduleQueueMessage<WhatsappSchedulePayload>>(
  async (message, metadata) => {
    if (metadata?.topicName !== WHATSAPP_SCHEDULE_TOPIC) {
      console.warn(
        "[POST /api/whatsapp/schedule/callback] Ignored callback for unexpected topic:",
        metadata?.topicName
      );
      return;
    }

    const payload = message?.payload;
    const kind =
      payload?.kind === "SCHEDULED_BROADCAST"
        ? "SCHEDULED_BROADCAST"
        : "SCHEDULED_DAILY";

    if (!verifyScheduleCallbackToken(kind, payload?.callbackToken)) {
      console.warn(
        "[POST /api/whatsapp/schedule/callback] Rejected unauthorized callback for kind:",
        kind
      );
      return;
    }

    if (
      kind === "SCHEDULED_BROADCAST" &&
      Array.isArray(payload?.logIds) &&
      payload.logIds.length > 0
    ) {
      await activateScheduledBroadcastLogs(payload.logIds);
      return;
    }

    const settings = await getOrInitWhatsappSettings();
    if (
      !settings.autoScheduleEnabled ||
      (settings.triggerMode !== "SCHEDULED_DAILY" &&
        settings.triggerMode !== "HYBRID")
    ) {
      return;
    }

    await dispatchDailyAttendanceNotifications({
      executionId: message?.executionId || `schedule-${Date.now()}`,
      triggerMode: "SCHEDULED_DAILY",
    });
  },
  {
    retry: (_err, meta) =>
      meta.deliveryCount < 3 ? { afterSeconds: 30 } : { acknowledge: true },
  }
);
