import dotenv from "dotenv";
dotenv.config();

import app from "./app";
import connectPostgres, { connectDB } from "./config/db";
import { prisma } from "./prisma/prismaClient";
import { Request, Response } from "express";

// ==========================================
// DATABASE CONNECTION
// ==========================================

let connectionPromise: Promise<void> | null = null;

const initializeDatabase = async (): Promise<void> => {
  if (!connectionPromise) {
    connectionPromise = (async () => {
      await connectDB();
      console.log("✅ MongoDB Connected");

      await connectPostgres();

      await prisma.$connect();
      console.log("✅ Prisma Connected");
    })().catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;
};

// ==========================================
// VERCEL SERVERLESS HANDLER
// ==========================================

export default async function handler(
  req: Request,
  res: Response,
) {
  try {
    await initializeDatabase();

    return app(req, res);
  } catch (error) {
    console.error("❌ Database initialization failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}