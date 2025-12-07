# 🚚 GreenLog API (Backend)

API RESTful desenvolvida para o sistema **GreenLog**, responsável pela gestão de logística reversa, controle de frota, rotas e agendamentos de coleta de resíduos.

## 🛠 Tecnologias Utilizadas

* **Runtime:** [Node.js](https://nodejs.org/) (v18+)
* **Linguagem:** [TypeScript](https://www.typescriptlang.org/)
* **Framework:** [Express.js](https://expressjs.com/)
* **ORM:** [Prisma](https://www.prisma.io/)
* **Banco de Dados:** [PostgreSQL](https://www.postgresql.org/)
* **Autenticação:** JWT (JsonWebToken) & BCrypt (Hash de senha)

## ⚙️ Pré-requisitos

* Node.js instalado.
* PostgreSQL rodando (localmente ou via Docker).

## 🚀 Como Rodar o Projeto

## Configurar o Backend
* cd backend
* npm install

# backend/.env
* DATABASE_URL="postgresql://SEU_USUARIO:SUA_SENHA@localhost:5432/greenlog?schema=public"
* JWT_SECRET="segredo_para_gerar_token"

# Criar as tabelas no banco
* npx prisma migrate dev --name init

# Inicie a API
* npm run dev
