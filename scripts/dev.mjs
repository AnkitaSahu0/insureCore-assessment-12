import { spawn } from "child_process";

const services = [
  {
    name: "analytics",
    cmd: "python",
    args: ["-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"],
    cwd: "apps/analytics",
  },
  {
    name: "api",
    cmd: process.platform === "win32" ? "npm.cmd" : "npm",
    args: ["--workspace=apps/api", "run", "dev"],
    cwd: ".",
  },
  {
    name: "web",
    cmd: process.platform === "win32" ? "npm.cmd" : "npm",
    args: ["--workspace=apps/web", "run", "dev"],
    cwd: ".",
  },
];

const children = services.map((svc) => {
  const child = spawn(svc.cmd, svc.args, {
    cwd: svc.cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  child.on("exit", (code) => {
    console.log(`[${svc.name}] exited with code ${code}`);
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
