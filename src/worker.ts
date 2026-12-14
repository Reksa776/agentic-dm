/**
 * Standalone BullMQ worker entrypoint.
 *
 *   npm run worker
 *
 * Next.js loads `.env` automatically, but this process does not, so load it
 * before importing modules that read DATABASE_URL / REDIS_URL.
 */
import { loadEnvFile } from "node:process";

try {
  loadEnvFile(".env");
} catch {
  // In production the variables usually come from the platform.
}

async function main(): Promise<void> {
  const { startWorkers } = await import("./lib/queue/worker");
  const runtime = startWorkers();

  console.log("[worker] AI Marketing Lab worker aktif. Menunggu job...");

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[worker] ${signal} diterima, menutup worker...`);
    await runtime.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error(
    `[worker] gagal start: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
