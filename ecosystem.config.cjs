// PM2 process definition for turath-mcp.
// This file is intentionally .cjs (CommonJS) even though package.json sets
// "type": "module" — PM2 loads ecosystem files with Node's CJS loader
// directly, and mixing that with the app's own ESM output causes silent
// module-resolution issues if left as .js under an ESM package.
//
// Run as a non-root user (see src/index.ts header comment): create/own this
// directory as e.g. the `turath` user, then run PM2 as that user, e.g.:
//   sudo -u turath pm2 start ecosystem.config.cjs
//   sudo -u turath pm2 save
module.exports = {
  apps: [
    {
      name: "turath-mcp",
      script: "dist/index.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "300M",
      env: {
        NODE_ENV: "production",
        PORT: "8799",
        SAHIFAH_API_BASE: "https://sahifah.online",
        // Public hostname(s) this server is reached at, for DNS-rebinding
        // protection (comma-separated). localhost is always allowed.
        // MCP_ALLOWED_HOSTS: "your-domain.com,www.your-domain.com",
        // SAHIFAH_API_KEY intentionally NOT set here — keep secrets out of
        // version-controlled process files. Set it via `pm2 set` / a
        // separate untracked env file / the OS environment instead, only
        // if you want a single-tenant fallback key server-side.
      },
      error_file: "logs/turath-mcp.err.log",
      out_file: "logs/turath-mcp.out.log",
      merge_logs: true,
      time: true,
    },
  ],
};
