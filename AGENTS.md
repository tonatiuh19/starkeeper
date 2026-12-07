# StarKeeper

California smog-station software. Vercel serverless, TiDB, passwordless email OTP.

## Commands

```bash
npm install
npm run dev          # Vite :8080, API :8081
npm test                 # fast: unit + ui
npm run test:all         # adds TiDB integration
npm run typecheck
npm run check:api-inline
npm run db:migrate
npm run deploy:prod  # git gate, migrations, typecheck, build, tests, vercel, smoke test, tag
```

Use npm only.

## Layout

- `client/` React SPA. Data through Redux thunks only.
- `api/index.ts` is the only serverless runtime. `import type` from `shared/` is allowed. No other relative runtime imports.
- `database/schema.sql` is the structure to read. Changes go in `database/migrations/` first, then `npm run db:migrate`, then update `schema.sql`.
- Admin lists use `client/components/ui/data-grid.tsx` with server-side search, sort, and pagination.
- Through 1194px the console matches the Groundwork shell: bottom tabs plus a More sheet. A wider desktop keeps the left rail.

## Roles

- `platform_owner` on `users`: cross-station access. Seeded for Alex Gomez (`alex@disruptinglabs.com`).
- Tenant roles on `tenant_memberships`: `owner`, `manager`, `technician`, `viewer`. A manager belongs to one shop. An owner may belong to several. The technician checks cars in, records the result, takes payment, and signs off. Staff and shop settings stay with the owner and the manager.
- Shop stations: Pomona, Ontario, and Highland. Alex is owner of each.

## Rules

See `.cursor/rules/`. New UI strings go in both locale files. The smog estimator is guidance, not an official result.
