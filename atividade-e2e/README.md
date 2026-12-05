# Atividade 2 — Testes End-to-End do cadastro de alunos

Suíte E2E em **Playwright + TypeScript** para a interface da pasta `atividade/`.

```
Playwright → Chromium → interface (Nginx) → API Express → PostgreSQL
```

API e banco são **reais** (sem mocks) nos cenários obrigatórios.

## Onde colocar esta pasta

Copie a pasta `atividade-e2e/` para a **raiz** do repositório `qualidade-2026-2-e2e`, ao lado de `atividade/`, `server/` e `database/`. O `compose.yml` desta pasta usa os contextos de build `../atividade`, `../server` e `../database`.

```
.
├── atividade/        (interface testada)
├── database/  server/  front/  e2e/
└── atividade-e2e/    ← esta suíte (independente da suíte e2e/ do Laboratório REST)
    ├── compose.yml           ambiente exclusivo dos testes
    ├── playwright.config.ts  baseURL http://localhost:18081, 1 worker
    ├── run.cjs               sobe o ambiente, roda os testes, salva logs e derruba tudo
    └── tests/
        ├── support.ts        restauração do banco, fixture e page object
        └── alunos.spec.ts    cenários
```

## Executar

Requisitos: Node.js 24, Docker em execução (Compose com `up --wait`) e a porta local `18081` livre.

```bash
cd atividade-e2e
npm install
npx playwright install chromium
npm run test:e2e
```

Não é preciso iniciar nada manualmente. O comando remove restos de execuções anteriores, constrói e inicia banco, API e interface, aguarda os healthchecks (incluindo `/api/students` pelo Nginx), executa os testes e, ao final (mesmo com falhas), salva os logs em `e2e-artifacts/compose.log` e remove os contêineres e volumes.

| Comando | Finalidade |
| --- | --- |
| `npm run test:e2e` | Ambiente + testes + encerramento |
| `npm run test:e2e -- --headed` | Executa com o navegador visível |
| `npm run test:e2e -- --grep "RA inválido"` | Filtra cenários pelo título |
| `npm run test:e2e:typecheck` | Verifica os tipos |
| `npm run test:e2e:report` | Abre o relatório HTML |

Se o processo for interrompido à força: `docker compose -f compose.yml -p atividade-e2e down -v --remove-orphans`.

## Banco isolado

- Projeto Docker próprio (`atividade-e2e`) e banco `atividade_e2e`, com credenciais próprias e armazenamento temporário (`tmpfs`). Não usa o `.env` da raiz nem o volume `aula4_database_data` da demonstração, e a porta do PostgreSQL não é publicada.
- `database/init.sql` cria as tabelas na inicialização.
- **Antes de cada teste**, a fixture `app` (`tests/support.ts`) executa `psql` dentro do contêiner do banco: `TRUNCATE ... RESTART IDENTITY` e insere três alunos conhecidos (101 Ana Souza, 102 Bruno Lima, 103 Carla Mendes). Assim cada teste é independente dos demais. O cenário de lista vazia restaura o banco sem alunos.

## Cenários

| Cenário obrigatório | Teste(s) |
| --- | --- |
| Listagem inicial | `listagem inicial…` — 3 linhas, com RA e nome, na ordem da API |
| Cadastro válido | `cadastra o aluno pela interface…` — POST 201 com o corpo esperado, mensagem de sucesso (`data-state="success"`) e aluno gravado (conferido na API) |
| Atualização da lista | `atualiza a tabela… sem recarregar` — 4 linhas; um marcador na página prova que não houve recarga |
| Limpeza do formulário | `limpa os campos RA e Nome…` |
| Persistência | `persistência…` — o aluno continua na tabela após `reload()` |
| Campos obrigatórios | 3 testes: ambos vazios, RA vazio, Nome vazio — nenhum POST é enviado e nada é gravado |
| RA inválido | 4 testes: `-1`, `0`, `1.5`, `2147483648` |
| Nome inválido | 4 testes: 1 caractere, 2 caracteres, 2 caracteres com espaços nas extremidades, somente espaços |
| RA duplicado | status 409, mensagem da API na tela, campos preenchidos, tabela e banco intactos |
| Lista vazia | texto «Nenhum aluno cadastrado.» e nenhuma linha |

Extras: maior RA permitido (`2147483647`), nome com 3 e com 100 caracteres, e falha da listagem (único cenário com resposta simulada).

Boas práticas aplicadas: cadastros feitos pela interface (preencher + clicar); seletores `getByLabel`, `getByRole` e `getByTestId`; esperas por condições observáveis e por respostas HTTP (`waitForResponse`, asserções com auto-espera); nenhum `waitForTimeout`; asserções sobre o conteúdo exibido, não apenas sobre o status HTTP.

Nas entradas inválidas, a rejeição é considerada observável quando aparece a mensagem de erro (`data-state="error"`) **ou** a validação nativa do navegador bloqueia o formulário; em ambos os casos o teste exige que a tabela e o banco permaneçam inalterados.
