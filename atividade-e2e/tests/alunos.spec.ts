import { ALUNOS_INICIAIS, expect, restaurarBanco, test } from "./support";

test.describe("Listagem", () => {
  test("listagem inicial: os alunos do banco aparecem na tabela ao abrir a página", async ({ app }) => {
    await app.abrir();

    await expect(app.linhas).toHaveCount(ALUNOS_INICIAIS.length);
    // A API ordena por nome; cada linha mostra RA e nome do aluno.
    for (const [indice, aluno] of ALUNOS_INICIAIS.entries()) {
      await expect(app.linhas.nth(indice)).toContainText(String(aluno.ra));
      await expect(app.linhas.nth(indice)).toContainText(aluno.name);
    }
    await expect(app.page.getByText("Nenhum aluno cadastrado.")).toHaveCount(0);
  });

  test("lista vazia: exibe 'Nenhum aluno cadastrado.' quando não há alunos", async ({ app }) => {
    restaurarBanco(false);

    await app.abrir();

    await expect(app.page.getByText("Nenhum aluno cadastrado.")).toBeVisible();
    await expect(app.linhas).toHaveCount(0);
  });
});

test.describe("Cadastro válido", () => {
  test("cadastra o aluno pela interface e exibe mensagem de sucesso", async ({ app }) => {
    await app.abrir();

    const resposta = await app.cadastrar(104, "Diego Alves");

    expect(resposta.status()).toBe(201);
    expect(await resposta.json()).toEqual({ ra: 104, name: "Diego Alves" });
    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "success");
    await expect(app.mensagemFormulario).toHaveText(/\S/);
    // O aluno realmente foi gravado no banco.
    expect(await app.alunosNaApi()).toContainEqual({ ra: 104, name: "Diego Alves" });
  });

  test("atualiza a tabela com o novo aluno sem recarregar a página", async ({ app }) => {
    await app.abrir();
    await expect(app.linhas).toHaveCount(3);
    await app.marcarPagina();

    await app.cadastrar(104, "Diego Alves");

    await expect(app.linhas).toHaveCount(4);
    await expect(app.linha("Diego Alves")).toContainText("104");
    // Os alunos anteriores continuam listados.
    for (const aluno of ALUNOS_INICIAIS) {
      await expect(app.linha(aluno.name)).toContainText(String(aluno.ra));
    }
    expect(await app.paginaFoiMantida()).toBe(true);
  });

  test("limpa os campos RA e Nome após o cadastro bem-sucedido", async ({ app }) => {
    await app.abrir();

    await app.cadastrar(104, "Diego Alves");

    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "success");
    await expect(app.ra).toHaveValue("");
    await expect(app.nome).toHaveValue("");
  });

  test("persistência: o aluno cadastrado continua na tabela após recarregar a página", async ({ app }) => {
    await app.abrir();
    await app.cadastrar(104, "Diego Alves");
    await expect(app.linha("Diego Alves")).toBeVisible();

    await app.page.reload();

    await expect(app.linhas).toHaveCount(4);
    await expect(app.linha("Diego Alves")).toContainText("104");
  });

  test("aceita o maior RA permitido (2147483647)", async ({ app }) => {
    await app.abrir();

    const resposta = await app.cadastrar("2147483647", "Eduarda Reis");

    expect(resposta.status()).toBe(201);
    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "success");
    await expect(app.linha("Eduarda Reis")).toContainText("2147483647");
  });

  test("aceita nome com exatamente 3 caracteres e nome com 100 caracteres", async ({ app }) => {
    const nomeLongo = "a".repeat(100);
    await app.abrir();

    await app.cadastrar(201, "Léo");
    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "success");
    await app.cadastrar(202, nomeLongo);
    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "success");

    await expect(app.linhas).toHaveCount(5);
    await expect(app.linha("Léo")).toContainText("201");
    await expect(app.linha(nomeLongo)).toContainText("202");
  });
});

test.describe("Validações", () => {
  const camposVazios: Array<{ cenario: string; ra: string; nome: string }> = [
    { cenario: "RA e Nome vazios", ra: "", nome: "" },
    { cenario: "RA vazio", ra: "", nome: "Fulano de Tal" },
    { cenario: "Nome vazio", ra: "301", nome: "" },
  ];

  for (const { cenario, ra, nome } of camposVazios) {
    test(`campos obrigatórios: impede o cadastro com ${cenario}`, async ({ app }) => {
      await app.abrir();

      await app.tentarCadastrar(ra, nome);

      await app.esperarRejeicao();
      // Nenhuma requisição de cadastro é enviada e nada é gravado.
      expect(app.postsEnviados).toHaveLength(0);
      await expect(app.linhas).toHaveCount(ALUNOS_INICIAIS.length);
      expect(await app.alunosNaApi()).toEqual(ALUNOS_INICIAIS);
    });
  }

  for (const raInvalido of ["-1", "0", "1.5", "2147483648"]) {
    test(`RA inválido: rejeita o RA ${raInvalido}`, async ({ app }) => {
      await app.abrir();

      await app.tentarCadastrar(raInvalido, "Fulano de Tal");

      await app.esperarRejeicao();
      await expect(app.linhas).toHaveCount(ALUNOS_INICIAIS.length);
      await expect(app.linha("Fulano de Tal")).toHaveCount(0);
      expect(await app.alunosNaApi()).toEqual(ALUNOS_INICIAIS);
    });
  }

  const nomesInvalidos: Array<{ cenario: string; nome: string }> = [
    { cenario: "1 caractere", nome: "A" },
    { cenario: "2 caracteres", nome: "Al" },
    { cenario: "2 caracteres cercados por espaços", nome: "   Al   " },
    { cenario: "somente espaços", nome: "     " },
  ];

  for (const { cenario, nome } of nomesInvalidos) {
    test(`nome inválido: rejeita nome com ${cenario}`, async ({ app }) => {
      await app.abrir();

      await app.tentarCadastrar(401, nome);

      await app.esperarRejeicao();
      await expect(app.linhas).toHaveCount(ALUNOS_INICIAIS.length);
      expect(await app.alunosNaApi()).toEqual(ALUNOS_INICIAIS);
    });
  }
});

test.describe("RA duplicado", () => {
  test("rejeita o cadastro, exibe mensagem de erro e mantém os campos preenchidos", async ({ app }) => {
    await app.abrir();

    const resposta = await app.cadastrar(101, "Outro Nome");

    expect(resposta.status()).toBe(409);
    await expect(app.mensagemFormulario).toHaveAttribute("data-state", "error");
    // Mensagem retornada pela API, apresentada ao usuário.
    await expect(app.mensagemFormulario).toContainText("Já existe um estudante com este RA");
    await expect(app.ra).toHaveValue("101");
    await expect(app.nome).toHaveValue("Outro Nome");
    // A tabela e o banco continuam intactos.
    await expect(app.linhas).toHaveCount(ALUNOS_INICIAIS.length);
    await expect(app.linha("Outro Nome")).toHaveCount(0);
    await expect(app.linha("Ana Souza")).toContainText("101");
    expect(await app.alunosNaApi()).toEqual(ALUNOS_INICIAIS);
  });
});

test.describe("Falha da API (extra, resposta simulada somente neste cenário)", () => {
  test("informa o erro quando a listagem falha", async ({ app }) => {
    await app.page.route("**/api/students", (rota) =>
      rota.request().method() === "GET"
        ? rota.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Erro interno" }) })
        : rota.continue(),
    );

    await app.page.goto("/");

    await expect(app.mensagemLista).toHaveAttribute("data-state", "error");
    await expect(app.mensagemLista).toHaveText(/\S/);
    await expect(app.linhas).toHaveCount(0);
  });
});
