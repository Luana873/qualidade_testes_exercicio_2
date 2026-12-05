// Prepara o ambiente Docker isolado, executa os testes e encerra os contêineres.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const composeFile = path.join(__dirname, "compose.yml");
const compose = (...args) =>
  spawnSync("docker", ["compose", "-f", composeFile, ...args], { stdio: "inherit", cwd: __dirname });

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:18081";

async function aguardarApiPeloNginx(limiteMs = 60_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    try {
      const resposta = await fetch(BASE_URL + "/api/students", { signal: AbortSignal.timeout(3000) });
      if (resposta.ok) return;
    } catch {
      // ainda não está disponível; tenta novamente
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("A API não respondeu em " + BASE_URL + "/api/students dentro do limite.");
}

function salvarLogs() {
  fs.mkdirSync(path.join(__dirname, "e2e-artifacts"), { recursive: true });
  const logs = spawnSync("docker", ["compose", "-f", composeFile, "logs", "--no-color"], {
    cwd: __dirname,
    encoding: "utf8",
  });
  fs.writeFileSync(path.join(__dirname, "e2e-artifacts", "compose.log"), (logs.stdout ?? "") + (logs.stderr ?? ""));
}

(async () => {
  let codigo = 1;
  try {
    compose("down", "-v", "--remove-orphans");
    if (compose("up", "-d", "--build", "--wait").status !== 0) {
      throw new Error("Falha ao iniciar o ambiente Docker.");
    }
    await aguardarApiPeloNginx();
    const npx = process.platform === "win32" ? "npx.cmd" : "npx";
    const testes = spawnSync(npx, ["playwright", "test", ...process.argv.slice(2)], {
      stdio: "inherit",
      cwd: __dirname,
      shell: process.platform === "win32",
    });
    codigo = testes.status ?? 1;
  } catch (erro) {
    console.error(erro.message);
  } finally {
    salvarLogs();
    compose("down", "-v", "--remove-orphans");
  }
  process.exit(codigo);
})();
