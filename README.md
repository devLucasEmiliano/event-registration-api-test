# API de inscrição em eventos

API HTTP para inscrição paga em eventos como workshops, cursos e encontros. O participante se inscreve, paga por Pix e garante a vaga.

O objetivo é criar e consultar pagamentos integrados ao gateway Juntos Se Faz, em ambiente de testes. Cada pagamento corresponde a uma transação no gateway. O projeto é a minha entrega do desafio técnico para a vaga de Desenvolvedor Back-end Júnior.

## Estado atual

O repositório tem só a estrutura inicial do NestJS: uma rota de exemplo (`GET /`) e os testes dela. Faltam o banco de dados (PostgreSQL com TypeORM), os módulos de eventos, inscrições e pagamentos, a integração com o gateway e o Swagger. A documentação de cada parte entra neste README junto com o código.

## Tecnologias

- TypeScript e NestJS 12, em projeto ESM
- Node.js 26 como runtime
- Bun como gerenciador de pacotes
- Vitest para os testes
- oxlint e Prettier para lint e formatação

## Como executar

Pré-requisitos: Node.js 26 e Bun.

```bash
bun install
bun run start:dev
```

A API sobe em `http://localhost:3000`. Para usar outra porta, defina a variável de ambiente `PORT`.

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
