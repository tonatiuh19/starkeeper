# StarKeeper

California smog-station software: check-in, results, payment, sign-off, and renewal reminders for multi-shop stations.

- **Stack:** React SPA (`client/`), one Vercel serverless function (`api/index.ts`), TiDB (MySQL), Resend email, passwordless email OTP.
- **Setup:** `npm install`, copy `.env.example` to `.env`, then `npm run db:migrate` and `npm run dev` (app :8080, API :8081).
- **Checks:** `npm run check:api-inline && npm run typecheck && npm test`
- **Deploy:** `npm run deploy:prod`

Working rules live in [AGENTS.md](AGENTS.md).
