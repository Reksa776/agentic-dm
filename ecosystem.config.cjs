/**
 * PM2 process definitions for the native VPS deployment (no Docker).
 *
 *   pm2 start ecosystem.config.cjs --update-env
 *   pm2 save
 *
 * Both apps read `.env` from the repository root; PM2 only provides NODE_ENV
 * and the bind address. Secrets stay in `.env` (mode 600), never in this file.
 */
const path = require("node:path");

const APP_DIR = __dirname;
const LOGS_DIR = path.join(APP_DIR, "logs");

const common = {
  cwd: APP_DIR,
  // `npm` is a shell executable, not a JS entrypoint.
  interpreter: "none",
  exec_mode: "fork",
  instances: 1,
  autorestart: true,
  max_restarts: 10,
  min_uptime: "10s",
  kill_timeout: 10_000,
  listen_timeout: 10_000,
  time: true,
  merge_logs: true,
  out_file: path.join(LOGS_DIR, "app.out.log"),
  error_file: path.join(LOGS_DIR, "app.err.log"),
};

module.exports = {
  apps: [
    {
      ...common,
      name: "marketing-lab-web",
      script: "npm",
      args: "run start",
      env: {
        NODE_ENV: "production",
        // Nginx proxies to this address; never expose the Next server directly.
        HOSTNAME: "127.0.0.1",
        PORT: "3000",
      },
    },
    {
      ...common,
      name: "marketing-lab-worker",
      script: "npm",
      args: "run worker",
      // The worker hosts BullMQ consumers, the publish sweep, the analytics
      // sweep, and the social token refresh sweep.
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
