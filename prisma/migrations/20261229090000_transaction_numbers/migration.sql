BEGIN;

ALTER TABLE "Payment" ADD COLUMN "transactionNumber" VARCHAR(50);
ALTER TABLE "WalletTransaction" ADD COLUMN "transactionNumber" VARCHAR(50);

-- Backfill both tables together without taking a lock per historical row.
WITH entries AS (
  SELECT id, created_at AS stamp, true AS payment FROM "Payment"
  UNION ALL
  SELECT id, "createdAt", false FROM "WalletTransaction"
), numbered AS (
  SELECT id, payment, 'TXN_' || to_char(stamp, 'YYYYMMDD') || '_' ||
    to_char(row_number() OVER (PARTITION BY stamp::date ORDER BY stamp, id, payment) - 1,
            'FM000000') AS num
  FROM entries
), payments AS (
  UPDATE "Payment" p SET "transactionNumber" = n.num
  FROM numbered n WHERE n.payment AND p.id = n.id
)
UPDATE "WalletTransaction" w SET "transactionNumber" = n.num
FROM numbered n WHERE NOT n.payment AND w.id = n.id;

CREATE UNIQUE INDEX "Payment_transactionNumber_key" ON "Payment" ("transactionNumber");
CREATE UNIQUE INDEX "WalletTransaction_transactionNumber_key" ON "WalletTransaction" ("transactionNumber");

CREATE FUNCTION assign_transaction_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prefix text;
  candidate text;
  start_number int := floor(random() * 1000000)::int;
BEGIN
  IF TG_TABLE_NAME = 'Payment' THEN
    prefix := to_char(NEW.created_at, 'YYYYMMDD');
  ELSE
    prefix := to_char(NEW."createdAt", 'YYYYMMDD');
  END IF;

  FOR attempt IN 0..999999 LOOP
    candidate := 'TXN_' || prefix || '_' || to_char((start_number + attempt) % 1000000, 'FM000000');
    -- Reserve this candidate until commit so concurrent inserts can try another.
    IF NOT pg_try_advisory_xact_lock(hashtextextended(candidate, 0)) THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT FROM "Payment" WHERE "transactionNumber" = candidate)
       AND NOT EXISTS (SELECT FROM "WalletTransaction" WHERE "transactionNumber" = candidate) THEN
      NEW."transactionNumber" := candidate;
      RETURN NEW;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Could not allocate transaction number for %', prefix;
END;
$$;

CREATE TRIGGER payment_transaction_number BEFORE INSERT ON "Payment"
FOR EACH ROW WHEN (NEW."transactionNumber" IS NULL) EXECUTE FUNCTION assign_transaction_number();
CREATE TRIGGER wallet_transaction_number BEFORE INSERT ON "WalletTransaction"
FOR EACH ROW WHEN (NEW."transactionNumber" IS NULL) EXECUTE FUNCTION assign_transaction_number();

COMMIT;
