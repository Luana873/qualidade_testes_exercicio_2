import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test as base, type Locator, type Page, type Response } from "@playwright/test";

const COMPOSE_FILE = path.resolve(__dirname, "..", "compose.yml");
const DB_USER = "e2e";
const DB_NAME = "atividade_e2e";

export interface Aluno {
  ra: number;
  name: string;
}

// Dados iniciais conhecidos. A API lista os alunos em ordem alfabética de nome.
export const ALUNOS_INICIAIS: readonly Aluno[] = [
  { ra: 101, name: "Ana Souza" },
  { ra: 102, name: "Bruno Lima" },
  { ra: 103, name: "Carla Mendes" },
];

/**
 * Restaura o banco EXCLUSIVO dos testes (projeto Docker atividade-e2e, banco atividade_e2e).
 * Executa psql dentro do contêiner do banco, que não publica porta no computador.
 * O banco da demonstração (compose.yml da raiz) nunca é tocado.
 */
export function restaurarBanco(comAlunosIniciais = true): void {
  const valores = ALUNOS_INICIAIS.map((a) => `(${a.ra}, '${a.name}')`).join(", ");
  const sql = [
    "BEGIN;",
    "TRUNCATE enrollments, students, courses RESTART IDENTITY CASCADE;",
    comAlunosIniciais ? `INSERT INTO students (ra, name) VALUES ${valores};` : "",
    "COMMIT;",
  ].join("\n");

  execFileSync(
    "docker",
    ["compose", "-f", COMPOSE_FILE, "exec", "-T", "database", "psql", "-U", DB_USER, "-d", DB_NAME, "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  );
}

/** Encapsula os seletores e as ações da interface atividade/. */
export class AlunosPage {
  readonly ra: Locator;
  readonly nome: Locator;
  readonly botaoCadastrar: Locator;
  readonly mensagemFormulario: Locator;
  readonly mensagemLista: Locator;
  readonly linhas: Locator;
  /** Requisições POST /api/students disparadas pela página (para provar que nada foi enviado). */
  readonly postsEnviados: string[] = [];

  constructor(readonly page: Page) {
    this.ra = page.getByLabel("RA");
    this.nome = page.getByLabel("Nome");
    this.botaoCadastrar = page.getByRole("button", { name: "Cadastrar aluno" });
    this.mensagemFormulario = page.getByTestId("form-message");
    this.mensagemLista = page.getByTestId("list-message");
    this.linhas = page.getByTestId("student-row");

    page.on("request", (requisicao) => {
      if (requisicao.method() === "POST" && new URL(requisicao.url()).pathname === "/api/students") {
        this.postsEnviados.push(requisicao.postData() ?? "");
      }
    });
  }

  async abrir(): Promise<void> {
    await this.page.goto("/");
    await expect(this.botaoCadastrar).toBeVisible();
    // A seção da lista expõe aria-busy durante a consulta.
    await expect(this.page.locator('[aria-busy="true"]')).toHaveCount(0);
  }

  linha(nome: string): Locator {
    return this.linhas.filter({ hasText: nome });
  }

  async preencher(ra: string | number, nome: string): Promise<void> {
    await this.ra.fill(String(ra));
    await this.nome.fill(nome);
  }

  /** Preenche o formulário, clica no botão e devolve a resposta HTTP do POST. */
  async cadastrar(ra: string | number, nome: string): Promise<Response> {
    await this.preencher(ra, nome);
    const [resposta] = await Promise.all([
      this.page.waitForResponse(
        (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/students",
      ),
      this.botaoCadastrar.click(),
    ]);
    return resposta;
  }

  /** Preenche e clica no botão sem esperar resposta (usado nas tentativas rejeitadas). */
  async tentarCadastrar(ra: string | number, nome: string): Promise<void> {
    await this.preencher(ra, nome);
    await this.botaoCadastrar.click();
  }

  /**
   * Aguarda uma rejeição observável pelo usuário: mensagem de erro (data-state="error")
   * ou bloqueio pela validação nativa do navegador (formulário inválido).
   */
  async esperarRejeicao(): Promise<void> {
    await expect
      .poll(
        () =>
          this.page.evaluate(() => {
            const mensagem = document.querySelector('[data-testid="form-message"]');
            const formulario = document.querySelector<HTMLFormElement>('[data-testid="student-form"]');
            return (
              mensagem?.getAttribute("data-state") === "error" ||
              (formulario !== null && !formulario.checkValidity())
            );
          }),
        { message: "Esperava mensagem de erro ou bloqueio pela validação do formulário." },
      )
      .toBe(true);
  }

  /** Consulta a API real, pelo mesmo caminho usado pelo navegador (Nginx -> Express -> PostgreSQL). */
  async alunosNaApi(): Promise<Aluno[]> {
    const resposta = await this.page.request.get("/api/students");
    expect(resposta.status()).toBe(200);
    return (await resposta.json()) as Aluno[];
  }

  /** Marca a página; se ela for recarregada, o marcador desaparece. */
  async marcarPagina(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as { __e2eMarcador: string }).__e2eMarcador = "mantido";
    });
  }

  async paginaFoiMantida(): Promise<boolean> {
    return this.page.evaluate(
      () => (window as unknown as { __e2eMarcador?: string }).__e2eMarcador === "mantido",
    );
  }
}

// Cada teste começa com o banco restaurado (3 alunos conhecidos), o que garante independência.
export const test = base.extend<{ app: AlunosPage }>({
  app: async ({ page }, use) => {
    restaurarBanco(true);
    await use(new AlunosPage(page));
  },
});

export { expect };
