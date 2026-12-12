import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig(({ mode }) => {
  const root = process.cwd();
  const env = loadEnv(mode, root, "");
  const keyPath = env.VITE_HTTPS_KEY ? resolve(root, env.VITE_HTTPS_KEY) : undefined;
  const certPath = env.VITE_HTTPS_CERT ? resolve(root, env.VITE_HTTPS_CERT) : undefined;
  const https = keyPath && certPath && existsSync(keyPath) && existsSync(certPath)
    ? { key: readFileSync(keyPath), cert: readFileSync(certPath) }
    : undefined;
  const apiTarget = env.VITE_API_PROXY_TARGET || "http://127.0.0.1:3000";
  const livekitTarget = env.VITE_LIVEKIT_PROXY_TARGET || "ws://127.0.0.1:7880";
  const proxy = {
    "/api": { target: apiTarget, changeOrigin: true },
    "/uploads": { target: apiTarget, changeOrigin: true },
    "/rtc": { target: livekitTarget, changeOrigin: true, ws: true },
    "/twirp": { target: livekitTarget.replace(/^ws/, "http"), changeOrigin: true },
  };

  return {
    plugins: [react()],
    optimizeDeps: { include: ["face-api.js"], exclude: ["lucide-react"] },
    server: { host: "0.0.0.0", port: 5173, strictPort: true, https, proxy },
    preview: { host: "0.0.0.0", port: 4173, strictPort: true, https, proxy },
  };
});
