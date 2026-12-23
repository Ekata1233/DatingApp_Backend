import cron from "node-cron";
import { expireSubmittedReactivations } from "./event.reactivation.lifecycle";
import { expireUnpaidEventBookings } from "../../payment/event-booking-expiry";

import {
  expireEventsService,
} from "./event.service";

let isRunning = false;
let isStarted = false;
let bookingExpiryRunning = false;

const runBookingExpiryJob = async () => {
  if (bookingExpiryRunning) return;
  bookingExpiryRunning = true;
  try {
    await expireUnpaidEventBookings();
  } catch (error) {
    console.error("[BOOKING EXPIRY CRON]", error);
  } finally {
    bookingExpiryRunning = false;
  }
};

// ======================================================
// EXECUTE EVENT COMPLETION / EXPIRY JOB
// ======================================================

const runEventExpiryJob = async () => {
  if (isRunning) {
    console.log(
      "[EVENT EXPIRY CRON] Previous job is still running",
    );

    return;
  }

  isRunning = true;

  try {
    const result = await expireEventsService();
    await expireSubmittedReactivations();

    if (
      result.completedDateCount > 0 ||
      result.completedEventCount > 0 ||
      result.expiredDateCount > 0 ||
      result.expiredEventCount > 0 ||
      result.failedEventCount > 0
    ) {
      console.log(
        "[EVENT EXPIRY CRON] Result:",
        {
          executedAt: new Date().toISOString(),

          completedDates:
            result.completedDateCount,

          completedEvents:
            result.completedEventCount,

          expiredDates:
            result.expiredDateCount,

          expiredEvents:
            result.expiredEventCount,

          failedEvents:
            result.failedEventCount,
        },
      );
    }
  } catch (error) {
    console.error(
      "[EVENT EXPIRY CRON] Error:",
      error,
    );
  } finally {
    isRunning = false;
  }
};

// ======================================================
// START EVENT EXPIRY CRON
// ======================================================

export const startEventExpiryCron = () => {
  if (isStarted) {
    return;
  }

  isStarted = true;

  cron.schedule("*/5 * * * *", () => runBookingExpiryJob(), {
    timezone: "Asia/Kolkata",
  });

  // Execute every minute

  cron.schedule(
    "* * * * *",

    () => {
      void runEventExpiryJob();
    },

    {
      timezone: "Asia/Kolkata",
    },
  );

  console.log(
    "[EVENT EXPIRY CRON] Started successfully",
  );

  // Run immediately when server starts
  // to recover events missed during downtime.

  void runBookingExpiryJob();
  void runEventExpiryJob();
};
