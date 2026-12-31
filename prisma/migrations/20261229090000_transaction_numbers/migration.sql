BEGIN;

-- Prevent concurrent writes during the backfill.
LOCK TABLE "Payment", "WalletTransaction"
IN SHARE ROW EXCLUSIVE MODE;

-- Generate unique transaction numbers.
CREATE FUNCTION assign_transaction_number()
RETURNS trigger LANGUAGE plpgsql AS $$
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
    candidate := 'TXN_' || prefix || '_' ||
      to_char(
        (start_number + attempt) % 1000000,
        'FM000000'
      );

    IF NOT pg_try_advisory_xact_lock(
      hashtextextended(candidate, 0)
    ) THEN
      CONTINUE;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM "Payment"
      WHERE "transactionNumber" = candidate
    )
    AND NOT EXISTS (
      SELECT 1 FROM "WalletTransaction"
      WHERE "transactionNumber" = candidate
    ) THEN
      NEW."transactionNumber" := candidate;
      RETURN NEW;
    END IF;
  END LOOP;

  RAISE EXCEPTION
    'Could not allocate transaction number for %', prefix;
END;
$$;

-- Temporary triggers for existing records.
CREATE TRIGGER payment_transaction_number_backfill
BEFORE UPDATE ON "Payment"
FOR EACH ROW
WHEN (
  OLD."transactionNumber" IS NULL
  AND NEW."transactionNumber" IS NULL
)
EXECUTE FUNCTION assign_transaction_number();

CREATE TRIGGER wallet_transaction_number_backfill
BEFORE UPDATE ON "WalletTransaction"
FOR EACH ROW
WHEN (
  OLD."transactionNumber" IS NULL
  AND NEW."transactionNumber" IS NULL
)
EXECUTE FUNCTION assign_transaction_number();

-- Backfill only missing transaction numbers.
UPDATE "Payment"
SET "transactionNumber" = NULL
WHERE "transactionNumber" IS NULL;

UPDATE "WalletTransaction"
SET "transactionNumber" = NULL
WHERE "transactionNumber" IS NULL;

-- Remove temporary backfill triggers.
DROP TRIGGER payment_transaction_number_backfill
ON "Payment";

DROP TRIGGER wallet_transaction_number_backfill
ON "WalletTransaction";

-- Permanent trigger for new payments.
CREATE TRIGGER payment_transaction_number
BEFORE INSERT ON "Payment"
FOR EACH ROW
WHEN (NEW."transactionNumber" IS NULL)
EXECUTE FUNCTION assign_transaction_number();

-- Permanent trigger for new wallet transactions.
CREATE TRIGGER wallet_transaction_number
BEFORE INSERT ON "WalletTransaction"
FOR EACH ROW
WHEN (NEW."transactionNumber" IS NULL)
EXECUTE FUNCTION assign_transaction_number();

COMMIT;