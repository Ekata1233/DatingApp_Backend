import { Router, type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import authMiddleware from "../../../middleware/auth.middleware";
import { prisma } from "../../../prisma/prismaClient";
import { createReport, listQuery, listReports, reportBody, resolveReport } from "./organizerReport.service";

const router = Router();
const uuid = z.string().uuid();
const employeeToken = z.object({ employeeId: uuid, roleId: uuid });
const resolution = z.object({ adminNote: z.string().trim().min(1).max(2000) }).strict();

function authorize(permission: "view" | "update"): RequestHandler {
  return async (req, res, next) => {
    const secret = process.env.JWT_SECRET;
    if (!secret) return res.status(500).json({ success: false, message: "Authentication unavailable" });
    const token = req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    let claims;
    try {
      claims = employeeToken.parse(jwt.verify(token ?? "", secret, { algorithms: ["HS256"] }));
    } catch {
      return res.status(401).json({ success: false, message: "Valid employee token required" });
    }
    const employee = await prisma.employee.findFirst({
      where: {
        id: claims.employeeId, roleId: claims.roleId, isActive: true,
        role: { isActive: true, permissions: { some: {
          module: "REPORT", OR: [{ all: true }, permission === "view" ? { view: true } : { update: true }],
        } } },
      },
      select: { id: true },
    });
    if (!employee) return res.status(403).json({ success: false, message: "Report access denied" });
    res.locals.employeeId = employee.id;
    next();
  };
}

router.post("/user/organizers/:businessId/report", authMiddleware, async (req, res) => {
  const businessId = uuid.parse(req.params.businessId);
  const reporterId = (req as typeof req & { user: { id: string } }).user.id;
  const data = await createReport(reporterId, businessId, reportBody.parse(req.body));
  if (data === null) return res.status(404).json({ success: false, message: "Organizer not found" });
  if (!data) return res.status(409).json({ success: false, message: "You already have a pending report for this organizer" });
  return res.status(201).json({ success: true, message: "Organizer reported successfully", data });
});

router.get("/admin/organizer-reports", authorize("view"), async (req, res) => {
  const data = await listReports(listQuery.parse(req.query));
  return res.json({ success: true, data });
});

router.patch("/admin/organizer-reports/:reportId/resolve", authorize("update"), async (req, res) => {
  const { adminNote } = resolution.parse(req.body);
  const data = await resolveReport(uuid.parse(req.params.reportId), res.locals.employeeId, adminNote);
  if (data === null) return res.status(409).json({ success: false, message: "Report already resolved" });
  if (!data) return res.status(404).json({ success: false, message: "Report not found" });
  return res.json({ success: true, message: "Organizer report resolved", data });
});

router.use(((error, _req, res, _next) => {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ success: false, message: error.issues[0].message });
  }
  if (error?.code === "P2010" && error.meta?.code === "42P01") {
    return res.status(503).json({ success: false, message: "Organizer report storage is not configured" });
  }
  console.error("Organizer report request failed", error?.code);
  return res.status(500).json({ success: false, message: "Organizer report request failed" });
}) as import("express").ErrorRequestHandler);

export default router;
