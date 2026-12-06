import { handleCallback } from "@vercel/queue";
import type { ScheduleQueueMessage } from "@vercel/schedules";
import {
  activateScheduledBroadcastLogs,
  dispatchDailyAttendanceNotifications,
} from "@/lib/whatsapp-server";

interface WhatsappSchedulePayload {
  kind?: "SCHEDULED_DAILY" | "SCHEDULED_BROADCAST";
  logIds?: string[];
}

export const POST = handleCallback<ScheduleQueueMessage<WhatsappSchedulePayload>>(
  async (message) => {
    const payload = message?.payload;
    if (
      payload?.kind === "SCHEDULED_BROADCAST" &&
      Array.isArray(payload.logIds) &&
      payload.logIds.length > 0
    ) {
      await activateScheduledBroadcastLogs(payload.logIds);
      return;
    }

    await dispatchDailyAttendanceNotifications({
      executionId: message?.executionId || `schedule-${Date.now()}`,
      triggerMode: "SCHEDULED_DAILY",
    });
  }
);
