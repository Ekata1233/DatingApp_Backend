import { Router } from "express";
import { downloadGuestInvoices, downloadWelvorsInvoice } from "./invoice.download";
import { invoiceDownloadAuth } from "./invoice.link";
import { partnerAuthMiddleware } from "../../../../middleware/partnerAuth.middleware";
import { requirePartnerRole } from "../../../../middleware/partnerRole.middleware";
import { getGuestInvoiceDetailsController, getInvoicesController } from "./invoice.controller";


const router = Router();

router.get(
  "/invoices",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getInvoicesController,
);

router.get(
  "/invoice/:eventDateId",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  getGuestInvoiceDetailsController,
);

router.get(
  "/invoices/welvors/download",
  partnerAuthMiddleware,
  requirePartnerRole("ORGANIZER"),
  downloadWelvorsInvoice,
);

router.get(
  "/invoices/download",
  invoiceDownloadAuth,
  requirePartnerRole("ORGANIZER"),
  downloadGuestInvoices,
);

router.get(
  "/invoice/:eventDateId/download",
  invoiceDownloadAuth,
  requirePartnerRole("ORGANIZER"),
  downloadGuestInvoices,
);

export default router;
