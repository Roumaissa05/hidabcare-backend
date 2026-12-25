# HidabCare backend

## Requirements
Node.js 22+, PostgreSQL 16+

## Run
1. Create the database user (in psql as postgres):
   `CREATE USER hidab PASSWORD 'hidab' CREATEDB;` then `CREATE DATABASE hidabcare OWNER hidab;`
2. `npm install`
3. Copy `.env.example` to `.env` and set `JWT_SECRET`
4. `npm run db:migrate -- --name init`
5. `npm run db:generate`
6. `npm run db:seed` (erases and reloads the fake data)
7. `npm start`

## Demo accounts (fake)
- staff@hidabcare.test / Demo1234!
- amina@hidabcare.test / Demo1234!

## AI tools used
TODO: list the files where AI helped with code (required by the course rules).
