# API de inscrição em eventos

API HTTP para inscrição paga em eventos como workshops, cursos e encontros. O participante se inscreve, paga por Pix e garante a vaga.

O objetivo é criar e consultar pagamentos integrados ao gateway Juntos Se Faz, em ambiente de testes. Cada pagamento corresponde a uma transação no gateway. O projeto é a minha entrega do desafio técnico para a vaga de Desenvolvedor Back-end Júnior.

## Estado atual

O repositório tem a estrutura inicial do NestJS, com uma rota de exemplo (`GET /`) e os testes dela, a configuração por variáveis de ambiente e o PostgreSQL local via Docker Compose. A API ainda não se conecta ao banco. Faltam essa conexão (TypeORM e migrations), os módulos de eventos, inscrições e pagamentos, a integração com o gateway e o Swagger. A documentação de cada parte entra neste README junto com o código.

## Tecnologias

- TypeScript e NestJS 12, em projeto ESM
- Node.js 26 como runtime
- Bun como gerenciador de pacotes
- PostgreSQL 18, executado localmente via Docker Compose
- Vitest para os testes
- oxlint e Prettier para lint e formatação

## Como executar

Pré-requisitos: Node.js 26, Bun e Docker.

```bash
bun install
cp .env.example .env
```

Abra o `.env` e preencha `GATEWAY_TOKEN` com o token de teste do Juntos Se Faz, que fica em "Minha conta" no site do gateway. Sem ele a API não sobe.

Suba o PostgreSQL:

```bash
docker compose up -d
```

O banco fica em `localhost:5433`, com usuário `postgres`, senha `postgres` e banco `events`, os mesmos valores da `DATABASE_URL` do `.env.example`. A porta é a 5433 para não disputar a 5432 com um PostgreSQL que já esteja instalado na máquina. Os dados ficam em um volume do Docker e continuam lá depois de `docker compose down`. Para apagar o banco e começar do zero, use `docker compose down -v`.

Depois inicie a API:

```bash
bun run start:dev
```

A API sobe em `http://localhost:3000`. Para usar outra porta, altere `PORT` no `.env`.

## Variáveis de ambiente

A API lê as variáveis do arquivo `.env` e confere todas na subida. Se uma obrigatória faltar ou tiver valor inválido, a aplicação para com uma mensagem que cita o nome da variável.

| Variável | Obrigatória | Padrão | Uso |
|---|---|---|---|
| `PORT` | não | `3000` | Porta HTTP da API |
| `DATABASE_URL` | sim | | Conexão com o PostgreSQL |
| `GATEWAY_BASE_URL` | sim | | URL base do gateway Juntos Se Faz |
| `GATEWAY_TOKEN` | sim | | Token Bearer do gateway. Fica só no `.env`, que está fora do git |
| `GATEWAY_TIMEOUT_MS` | não | `5000` | Tempo máximo de cada chamada ao gateway, em milissegundos |
| `RESERVATION_TTL_MINUTES` | não | `30` | Prazo da reserva de vaga, em minutos |

Para conferir se o token funciona, sem exibi-lo no terminal:

```bash
node --env-file=.env -e "fetch(process.env.GATEWAY_BASE_URL + '/health', { headers: { Authorization: 'Bearer ' + process.env.GATEWAY_TOKEN } }).then(async r => console.log(r.status, await r.text()))"
```

A resposta esperada é `200 {"status":"ok","environment":"staging","simulated":true}`. Um `401` com `invalid_token` indica token errado.

## Como testar

```bash
# testes unitários
bun run test

# testes e2e
bun run test:e2e
```

## Uso de inteligência artificial

Uso o Claude Code, da Anthropic. A estrutura inicial do projeto veio do `nest new`, sem IA.

| Etapa | O que foi feito com IA | Como foi revisado e testado |
|---|---|---|
| Definição de escopo e regras de domínio | Organização dos requisitos do desafio e das regras de negócio (entidades, estados e transições) antes de escrever código. | Comparei cada requisito e regra com o enunciado do desafio. |
| README inicial | Redação do texto, a partir de decisões que tomei respondendo a perguntas da ferramenta. | Revisei o texto e conferi que os comandos de instalação, execução e testes funcionam na minha máquina. |
| Configuração por variáveis de ambiente | `.env.example`, validação das variáveis na subida (`src/config/env.validation.ts`) e os testes dela. | Rodei os testes unitários e o e2e, subi a API com e sem `.env` para ver a subida falhar citando as variáveis que faltam, e chamei `GET /health` do gateway com o token real (resposta 200). |
| Docker Compose do banco | Explicação de cada linha do `compose.yaml`, que escrevi à mão, diagnóstico de um mapeamento de porta errado e redação do trecho deste README sobre o banco. | Subi o contêiner, consultei a versão do banco com `psql` dentro dele e conferi a porta publicada com `docker compose port db 5432`. |
