# M5_TEST_1A

M5_TEST_1A is a manual test platform for admins and users.

Admins create tests by hand, set one total time limit for the whole test, publish tests, and view submitted results. Users enter their name, take published tests, jump between questions, see which questions are answered or unanswered, and view their completed test results.

## Features

- Admin login with JWT
- Manual test creation and editing
- Draft, published, and archived statuses
- One total time limit per test
- Single-answer and multi-answer questions
- Optional option shuffling
- Question navigation during the test
- Answered and unanswered question indicators
- Final result screen after submit only
- User result history by user name
- MongoDB for hosting, with `db.json` fallback for local development

## Local Setup

1. Copy `.env.example` to `.env`.

2. Install dependencies:

```bash
npm install
```

3. Start the app:

```bash
npm start
```

4. Open:

```text
http://localhost:3000
```

If `MONGO_URL` is empty, the app uses `db.json`. For real hosting, use MongoDB Atlas or another persistent MongoDB service.

## Demo Commands

Create a demo published test:

```bash
npm run seed:demo
```

Submit the first public test:

```bash
npm run submit:demo
```

## Docker

Local Docker run with MongoDB:

```bash
docker compose up --build -d
```

The app runs on:

```text
http://localhost:3000
```

## Hosting Notes

Recommended simple hosting setup:

- Node.js hosting: Render, Railway, Fly.io, VPS, or any platform that supports Node 18+
- Database: MongoDB Atlas
- Start command: `npm start`
- Build command: `npm install`
- Required environment variables:
  - `PORT`
  - `MONGO_URL`
  - `JWT_SECRET`
  - `ADMIN_USER`
  - `ADMIN_PASS`

Do not rely on `db.json` on production hosting because many platforms have temporary file systems.

## Vercel Deployment

This repo is now shaped to work on Vercel too.

1. Push the repo to GitHub.
2. Import the repository in Vercel.
3. Set these environment variables in Vercel:

```text
MONGO_URL
JWT_SECRET
ADMIN_USER
ADMIN_PASS
```

4. Leave `MONGO_URL` empty only for local testing. On Vercel, use MongoDB Atlas.
5. Deploy with the default settings. The root entrypoint is [`index.js`](./index.js) and the app serves [`public/index.html`](./public/index.html) at `/`.

Important:

- `db.json` is only a local fallback.
- Do not upload files or depend on filesystem writes in production.
- Static assets should live in `public/`.

## API Overview

- `POST /api/admin/login` - admin login
- `GET /api/tests` - public published tests, or all tests with admin token
- `POST /api/tests` - admin creates a manual test
- `GET /api/tests/:id` - public safe test view, or full admin view
- `PUT /api/tests/:id` - admin updates a test
- `POST /api/tests/:id/approve` - admin publishes a test
- `POST /api/tests/:id/submit` - user submits answers and receives final result
- `GET /api/attempts?userName=...` - user result history
- `GET /api/tests/:id/attempts` - admin result history for one test
- `GET /api/health` - runtime health check
