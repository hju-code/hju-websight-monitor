/**
 * PM2 ecosystem for server34 — separate from ai-helper / HJU-IR / invite / translate processes.
 * Ports on server34: IR 3000, AI Helper 3001, invite 3002, WebSight 3040, translate 3050.
 * Secrets live in .env.production.local next to package.json (Next.js loads it for build and start).
 * Public URL: https://invite.hj.ac.kr/websight (nginx location /websight → 127.0.0.1:3040).
 */
module.exports = {
  apps: [
    {
      name: "hju-websight-monitor",
      cwd: process.env.WEBSIGHT_ROOT || "/opt/hju/hju-websight-monitor",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3040",
      // pdfjs-dist 6 needs Node 22+ (Promise.withResolvers). Server34's default node is 20,
      // so start with:  WEBSIGHT_NODE="$(nvm which 22)" pm2 start deploy/pm2.ecosystem.config.cjs
      interpreter: process.env.WEBSIGHT_NODE || "node",
      exec_mode: "fork",
      instances: 1,
      env: {
        NODE_ENV: "production",
        PORT: "3040",
      },
      max_restarts: 10,
      max_memory_restart: "800M",
      time: true,
    },
  ],
};
