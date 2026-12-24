import { Router, type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../../../prisma/prismaClient";
import imagekit from "../../../utils/imagekit";

const router = Router();
const uuid = z.string().uuid();
const employeeToken = z.object({ employeeId: uuid, roleId: uuid });
const partnerReports = { reportedByRole: { in: ["ORGANIZER", "HOST"] } };

function requireReportPermission(action: "view" | "update"): RequestHandler {
  return async (req, res, next) => {
    // Permit direct local Postman calls only. Keep browser and proxy traffic authenticated.
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
    const forwarded = Object.keys(req.headers).some(key =>
      key === "forwarded" || key.startsWith("x-forwarded-") || key === "x-real-ip" || key === "via"
    );
    if (local && ["localhost", "127.0.0.1", "[::1]"].includes(req.hostname) &&
        !forwarded && !req.headers.origin && !req.headers["sec-fetch-site"] && !req.headers.authorization) {
      res.locals.employeeId = null;
      return next();
    }
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ success: false, message: "Employee token required" });
    let claims: z.infer<typeof employeeToken>;
    try {
      claims = employeeToken.parse(jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ["HS256"] }));
    } catch {
      return res.status(401).json({ success: false, message: "Invalid employee token" });
    }
    try {
      const employee = await prisma.employee.findFirst({
        where: {
          id: claims.employeeId, roleId: claims.roleId, isActive: true,
          role: {
            isActive: true,
            permissions: { some: { module: "REPORT", OR: [{ all: true }, { [action]: true }] } },
          },
        },
        select: { id: true },
      });
      if (!employee) return res.status(403).json({ success: false, message: "Report permission required" });
      res.locals.employeeId = employee.id;
      next();
    } catch (error) {
      next(error);
    }
  };
}

const filters = z.object({
  userId: uuid.optional(),
  ticketId: z.string().trim().regex(/^[A-Za-z0-9-]{1,50}$/).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

router.get("/", requireReportPermission("view"), async (req, res, next) => {
  const parsed = filters.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ success: false, errors: parsed.error.issues });
  const { userId, ticketId, page, limit } = parsed.data;
  try {
    const where = {
      ...partnerReports,
      guestId: userId,
      details: ticketId ? { startsWith: `[Ticket: ${ticketId}]\n` } : undefined,
    };
    const [total, reports] = await prisma.$transaction([
      prisma.eventIncidentReport.count({ where }),
      prisma.eventIncidentReport.findMany({
        where, skip: (page - 1) * limit, take: limit,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { guest: { select: { full_name: true } }, event: { select: { title: true } } },
      }),
    ]);
    const data = reports.map(({ guestId, guest, event, details, mediaUrls, ...report }) => {
      const prefix = details.match(/^\[Ticket: ([^\]\r\n]+)\]\n/);
      return {
        ...report, userId: guestId, userName: guest?.full_name ?? null, eventTitle: event.title,
        ticketId: prefix?.[1] ?? null, details: details.slice(prefix?.[0].length ?? 0),
        mediaUrls: mediaUrls.map(src => imagekit.url({ src, signed: true, expireSeconds: 300 })),
      };
    });
    res.set("Cache-Control", "no-store").json({ success: true, data, total, page, limit });
  } catch (error) {
    next(error);
  }
});

const resolution = z.object({ adminNote: z.string().trim().min(1).optional() }).strict();

router.patch("/:reportId/resolve", requireReportPermission("update"), async (req, res, next) => {
  const id = uuid.safeParse(req.params.reportId);
  const body = resolution.safeParse(req.body ?? {});
  if (!id.success || !body.success) {
    return res.status(400).json({ success: false, message: "Invalid report ID or admin note" });
  }
  try {
    const where = { ...partnerReports, id: id.data };
    const data = {
      status: "RESOLVED" as const, reviewedBy: res.locals.employeeId as string | null,
      reviewedAt: new Date(), adminNote: body.data.adminNote,
    };
    const updated = await prisma.eventIncidentReport.updateMany({
      where: { ...where, status: { in: ["PENDING", "UNDER_REVIEW", "VERIFIED"] } },
      data,
    });
    if (!updated.count) {
      const found = await prisma.eventIncidentReport.count({ where });
      return res.status(found ? 409 : 404).json({
        success: false, message: found ? "Report already closed" : "Report not found",
      });
    }
    res.json({ success: true, message: "Incident report resolved", data: { id: id.data, ...data } });
  } catch (error) {
    next(error);
  }
});

export default router;
