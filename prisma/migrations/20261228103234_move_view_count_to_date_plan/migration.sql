BEGIN;

ALTER TABLE "DatePlan" ADD COLUMN "viewCount" INTEGER NOT NULL DEFAULT 0;
LOCK TABLE "DatePlanUserBoost" IN SHARE ROW EXCLUSIVE MODE;

UPDATE "DatePlan" AS plan
SET "viewCount" = totals.views
FROM (
  SELECT "datePlanId", SUM("viewCount")::integer AS views
  FROM "DatePlanUserBoost"
  GROUP BY "datePlanId"
) AS totals
WHERE plan.id = totals."datePlanId";

ALTER TABLE "DatePlanUserBoost" DROP COLUMN "viewCount";

COMMIT;
