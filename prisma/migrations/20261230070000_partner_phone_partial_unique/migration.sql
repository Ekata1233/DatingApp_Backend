BEGIN;

CREATE UNIQUE INDEX "event_partners_non_deleted_phone_key"
ON "event_partners" ("phoneNumber")
WHERE "accountStatus" <> 'DELETED';

DROP INDEX "event_partners_phoneNumber_key";

COMMIT;
