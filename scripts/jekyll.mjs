import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localRubyBin = path.resolve(root, "../.tools/ruby-3.3.12/bin");
const localBundle = path.join(localRubyBin, "bundle");
const useLocalRuby = existsSync(localBundle);
const env = { ...process.env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };

if (useLocalRuby) {
  env.PATH = `${localRubyBin}:${env.PATH || ""}`;
}

const child = spawn(useLocalRuby ? localBundle : "bundle", ["exec", "jekyll", ...process.argv.slice(2)], {
  cwd: root,
  env,
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("error", (error) => {
  console.error(`Unable to start Jekyll: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
