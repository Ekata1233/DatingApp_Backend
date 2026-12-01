export const getWeekendEndDate = (
  now: Date = new Date(),
): Date => {
  // IST offset: UTC + 5:30
  const IST_OFFSET = 330 * 60 * 1000;

  const istNow = new Date(
    now.getTime() + IST_OFFSET,
  );

  // Sunday = 0, Saturday = 6
  const currentDay = istNow.getUTCDay();

  const daysUntilSaturday =
    (6 - currentDay + 7) % 7;

  const weekendEnd = new Date(istNow);

  // Next Sunday at 00:00:00 IST
  // Exclusive upper boundary
  weekendEnd.setUTCDate(
    istNow.getUTCDate() + daysUntilSaturday + 1,
  );

  weekendEnd.setUTCHours(0, 0, 0, 0);

  // Convert IST boundary back to UTC
  return new Date(
    weekendEnd.getTime() - IST_OFFSET,
  );
};