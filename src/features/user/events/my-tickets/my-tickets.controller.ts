import type { Request, Response } from "express";
import { getMyTickets } from "./my-tickets.service";
import { myTicketsQuerySchema } from "./my-tickets.validation";

export async function getMyTicketsController(req: Request & { user?: { id: string } }, res: Response) {
  if (!req.user?.id) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  const query = myTicketsQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ success: false, message: "Invalid ticket filters", errors: query.error.issues });
  }

  try {
    const data = await getMyTickets(req.user.id, query.data);
    return res.json({ success: true, data });
  } catch (error) {
    console.error("Get my tickets error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch tickets" });
  }
}
