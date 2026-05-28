import { spawn } from "node:child_process";
import { startApiServer } from "../server/index.mjs";

const apiServer = startApiServer({ port: 5174 });

const vite = spawn("npm.cmd", ["run", "client", "--", "--host", "127.0.0.1", "--port", "5173"], {
  cwd: process.cwd(),
  shell: false,
  stdio: "inherit",
});

function shutdown() {
  vite.kill();
  apiServer.close();
}

process.on("SIGINT", () => {
  shutdown();
  process.exit(0);
});

process.on("SIGTERM", () => {
  shutdown();
  process.exit(0);
});

vite.on("exit", (code) => {
  apiServer.close();
  process.exit(code ?? 0);
});
