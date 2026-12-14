import { PrismaClient } from "@prisma/client";

// Reuse one client across Next.js hot reloads in development; avoid opening a
// new connection pool on every module evaluation.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
