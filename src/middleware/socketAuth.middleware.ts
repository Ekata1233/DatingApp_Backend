import type { Server, Socket } from "socket.io";
import { prisma } from "../prisma/prismaClient";
import jwt from "jsonwebtoken";

interface JwtPayload {
  userId: string;
  sessionId?: string;
  exp: number;
}

let server: Server | undefined;

export function disconnectSession(id: string) {
  server?.in(`session:${id}`).disconnectSockets(true);
}

export function registerSessionSockets(io: Server) {
  server = io;
  io.on("connection", (socket) => {
    const { sessionId, expiresAt } = socket as AuthenticatedSocket;
    if (!sessionId || !expiresAt) return;
    socket.join(`session:${sessionId}`);
    // A legacy 30-day JWT exceeds Node's maximum timeout.
    let timer: NodeJS.Timeout;
    function checkExpiry() {
      const remaining = expiresAt! - Date.now();
      if (remaining <= 0) {
        socket.emit("ACCESS_TOKEN_EXPIRED");
        socket.disconnect(true);
        return;
      }
      timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    }
    socket.once("disconnect", () => clearTimeout(timer));
    checkExpiry();
  });
}

export interface AuthenticatedSocket extends Socket {
  userId: string;
  sessionId?: string;
  expiresAt?: number;
}

export const socketAuthMiddleware = async (
  socket: Socket,
  next: (err?: Error) => void,
) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers.authorization?.replace("Bearer ", "");

    if (!token) {
      return next(new Error("Authentication token required"));
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET as string,
    ) as JwtPayload;

    if (!decoded.userId) {
      return next(new Error("Invalid authentication token"));
    }

    // Google login currently issues a JWT without a mobile session.
    if (decoded.sessionId) {
      const session = await prisma.userSession.findFirst({
        where: {
          id: decoded.sessionId,
          userId: decoded.userId,
          isActive: true,
          expiresAt: { gt: new Date() },
          user: { deleted_at: null, account_status: { in: ["ACTIVE", "PAUSED"] } },
        },
        select: { expiresAt: true },
      });
      if (!session || !Number.isFinite(decoded.exp)) {
        return next(new Error("SESSION_EXPIRED"));
      }
      const authenticated = socket as AuthenticatedSocket;
      authenticated.sessionId = decoded.sessionId;
      authenticated.expiresAt = Math.min(decoded.exp * 1000, session.expiresAt.getTime());
    }
    (socket as AuthenticatedSocket).userId = decoded.userId;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) return next(new Error("ACCESS_TOKEN_EXPIRED"));
    next(new Error("Unauthorized"));
  }
};
