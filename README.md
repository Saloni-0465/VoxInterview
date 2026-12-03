# VoxInterview

A voice-first technical mock interview app. The repository contains a React/Vite client and a TypeScript/Express API in npm workspaces.

## Current implementation

- Responsive landing, dashboard, interview setup, live interview, report, history, and account screens.
- Email/password registration and sign-in with bcrypt password hashing and JWT sessions.
- PostgreSQL/Prisma schema for users, sessions, questions, responses, evaluations, and timestamped transcript turns.
- Stateful interviewer service with context-aware follow-up prompts and structured AI output.
- Gemini provider adapter for conversation, audio transcription, and TTS. API keys stay on the server. An OpenAI adapter remains available as an optional provider.
- Gemini 503 capacity responses automatically retry once with a configurable fallback model; quota and key errors are surfaced separately.
- Browser microphone recording uploads audio to the server for Gemini transcription; typed answers are also supported.
- Redis session context cache (configured with `REDIS_URL`); PostgreSQL remains the durable source of truth.
- Actual report generation from the full session transcript. No seeded scores or pretend AI answers are used.

The report is generated when the user ends the interview. The dashboard/history currently show honest empty states; they are not yet populated from the session-list endpoints.

## Requirements

- Node.js 20+
- PostgreSQL 14+
- Redis 6+ (optional; session context caching is disabled if `REDIS_URL` is omitted)
- Gemini API key with access to Gemini Interactions and speech generation models

## Setup

1. Copy `.env.example` to `server/.env` and fill in `DATABASE_URL`, `JWT_SECRET`, and `GEMINI_API_KEY`. `REDIS_URL` is optional. Keep `AI_PROVIDER="gemini"`.
2. Install dependencies from the repository root:

   ```sh
   npm install
   ```

3. Generate Prisma Client and apply the schema:

   ```sh
   npm run db:generate
   npm run db:migrate
   ```

4. Start both apps:

   ```sh
   npm run dev
   ```

5. Open <http://localhost:5173>. The API listens on port 4000.

For a deployed client, set `VITE_API_URL` at client build time. Configure `CLIENT_ORIGIN` on the server to the deployed client origin. Never put `GEMINI_API_KEY`, `OPENAI_API_KEY`, `JWT_SECRET`, or database credentials in client environment variables.

## API outline

- `POST /api/auth/register`, `POST /api/auth/login`
- `POST /api/interviews`, `POST /api/interviews/:id/turn`, `POST /api/interviews/:id/complete`
- `GET /api/interviews`, `GET /api/interviews/:id`
- `POST /api/speech/transcribe` (raw audio), `POST /api/speech/synthesize`
- `GET /api/health`

Interview and speech routes require `Authorization: Bearer <token>`.
