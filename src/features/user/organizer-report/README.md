# Organizer reports

## Manual Prisma setup

Add this model to the Prisma schema. It reuses the existing ReportStatus enum.

```prisma
model OrganizerReport {
  id           String          @id @default(uuid()) @db.Uuid
  reporterId   String          @db.Uuid
  businessId   String          @db.Uuid
  reason       String          @db.VarChar(50)
  description  String?         @db.Text
  status       ReportStatus    @default(PENDING)
  isOpen       Boolean?        @default(true)
  adminNote    String?         @db.Text
  reviewedById String?         @db.Uuid
  resolvedAt   DateTime?
  createdAt    DateTime        @default(now())
  reporter     User            @relation(fields: [reporterId], references: [id], onDelete: Restrict)
  business     BusinessDetails @relation(fields: [businessId], references: [id], onDelete: Restrict)
  reviewedBy   Employee?       @relation(fields: [reviewedById], references: [id], onDelete: SetNull)

  @@unique([reporterId, businessId, isOpen])
  @@index([businessId, createdAt])
  @@index([status, createdAt])
  @@index([createdAt])
  @@map("organizer_reports")
}
```

Add one reverse relation inside each existing model.

| Model | Field |
| --- | --- |
| User | `organizerReports OrganizerReport[]` |
| BusinessDetails | `organizerReports OrganizerReport[]` |
| Employee | `reviewedOrganizerReports OrganizerReport[]` |

Keep isOpen nullable. Pending reports use true. Resolution sets it to NULL so PostgreSQL allows multiple historical reports and only one open report per user and business.

After editing, review the migration in development before deploying.

```sh
npx prisma validate --schema prisma/schema
npx prisma migrate dev --schema prisma/schema --name organizer_reports
npx prisma generate --schema prisma/schema
```

## Requests

Use a user Bearer token and the organizer profile's businessId for `POST /api/user/organizers/:businessId/report`.

```json
{"reason":"PAYMENT_ISSUE","description":"I was charged twice."}
```

Reasons include FRAUD, HARASSMENT, SAFETY_CONCERN, MISLEADING_INFORMATION, PAYMENT_ISSUE, INAPPROPRIATE_BEHAVIOR, SPAM and OTHER. OTHER requires a description.

Both admin endpoints accept unauthenticated requests. Anyone with access can read reporter details and resolve reports. New resolutions leave `reviewedById` null.

List reports with `GET /api/admin/organizer-reports?page=1&limit=20`. Optional filters are businessId and status (PENDING or RESOLVED).

Resolve a pending report with `PATCH /api/admin/organizer-reports/:reportId/resolve`.

```json
{"adminNote":"Confirmed the duplicate charge was refunded."}
```
