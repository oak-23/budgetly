# Budgetly

> **Disclaimer:** This project is an independent, non-commercial open-source tool. It is not affiliated with any commercial Budgetly products.

Mobile-first shared trip expenses, with an original Paris-inspired interface, text-only Budgetly branding, headings without full stops, and no decorative bullet markers. React, TypeScript, Cloudflare Workers, D1 (SQLite), and a Redis REST cache. No external fonts, analytics, advertising, or payment processor.

Mobile dialogs separate close controls from headings and supporting text. Date/note fields and per-person amount inputs stack on phones, category pickers use three columns, and payer/split toggles sit below their labels. Icon buttons have centered 44px touch targets; long text wraps without widening the page. Desktop forms retain paired fields.

## Run locally

Use Node.js 24 or later and npm.

```sh
npm install
npm run db:migrate
npm run dev
```

Open **http://localhost:5190**. Create an account, create your trip, then add your travel group. Local D1 data is stored under `.wrangler/`; production D1 is separate. Port 5190 avoids another application already using 5173 on the development workstation.

### Redis

Create an [Upstash Redis database](https://console.upstash.com/redis). Copy `.dev.vars.example` to `.dev.vars` and fill in its REST URL and token. Secrets stay on the Worker; the browser never receives them. Restart the development server after changing secrets.

The current ignored `.dev.vars`, if present, contains a **temporary development Redis database that expires after 72 hours**. Replace it with your own database for ongoing use. Never commit or deploy those temporary credentials.

Redis stores trip snapshots for five minutes, keyed by a D1-backed generation. D1 triggers advance the generation for every ledger or membership change. Authorization always happens against D1 before reading Redis, and the current viewer's identity is attached after reading the shared snapshot. Missing Redis configuration or a cache outage bypasses the cache without losing D1 writes.

## Deploy to Cloudflare

1. Sign in and create your production D1 database:

   ```sh
   npx wrangler login
   npx wrangler d1 create budgetly
   ```

2. Set `database_id` in `wrangler.jsonc` to the ID Cloudflare returns, or keep your existing production database ID if it is already configured. Keep the binding named `DB`. If Wrangler offers to add another binding, retain only this one binding.

3. Apply the schema to production:

   ```sh
   npm run db:migrate:remote
   ```

4. Configure your own production Redis credentials as Worker secrets:

   ```sh
   npx wrangler secret put UPSTASH_REDIS_REST_URL --config wrangler.jsonc
   npx wrangler secret put UPSTASH_REDIS_REST_TOKEN --config wrangler.jsonc
   ```

5. Deploy the React assets and API as one Worker:

   ```sh
   npm run deploy
   ```

Use the HTTPS `workers.dev` address returned by Wrangler, or connect your custom domain. The app and API must share an origin. No remote deployment is performed by local development or tests. Production requires your Cloudflare account, configured D1 database, and Redis runtime secrets.

### Git-connected Cloudflare Workers Builds

In your Worker, open **Settings → Build** and use:

| Setting | Value |
| --- | --- |
| Root directory | Repository root |
| Build command | Leave blank |
| Deploy command | `npx wrangler deploy` |

The checked-in `wrangler.jsonc` declares `assets.directory` as `./dist/client` and a custom build command of `npm run build`. On a fresh CI checkout, direct Wrangler deployment builds the app before validating and uploading the React asset directory. No separate dashboard build command or committed `dist/` files are required.

`npm run deploy` uses the same configuration explicitly, so local deployments cannot accidentally skip the build because of a cached Vite deployment redirect. During the Vite phase, the plugin may note that it ignores Wrangler's `build` setting: the outer Wrangler process has already invoked that command, and Vite controls its own compilation.

Push the updated configuration and scripts before retrying Cloudflare's build. The deployment log should show `[custom build] Running: npm run build` before the asset upload.

For a local packaging check that does not publish or change the production database:

```sh
npm run deploy -- --dry-run
```

### Connect a custom domain

After deployment, open **Settings → Domains & Routes → Add → Custom Domain** on the same Worker. The domain must be in an active Cloudflare zone you own. Cloudflare configures DNS and HTTPS for the hostname. If your main domain already hosts another website, use a separate subdomain such as `travel.yourdomain.com` rather than taking over that website's hostname.

No frontend API URL change is needed: requests use `/api`, and new invite links use the current hostname. Keep the same Worker and D1 binding so existing trips and accounts remain available.

- Users must sign in once on the new hostname; browser cookies do not transfer between domains.
- Previously shared invite links retain the old hostname. Share new links from the custom domain, or keep the old hostname available during the transition.
- Pick one primary hostname. If you want both the root domain and `www`, redirect one to the other; a Custom Domain matches only its exact hostname.
- Keep `/api/*` on the same HTTPS hostname as the app. This preserves the app's origin checks and secure login cookies.

See Cloudflare's [build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) and [Custom Domains guide](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

## How expenses work

- Each trip has one currency: EUR by default, with GBP and USD available when creating a trip. The currency cannot be changed later; there is no exchange-rate conversion.
- Add tracked members before they create accounts. Share the private invite link; they can claim their existing name without losing historical expenses. Invite links are access credentials: share only with the travel group. All joined members can manage that trip's ledger.
- Each expense records **what everyone owes** separately from **what everyone paid**. Use equal shares or exact amounts for different restaurant orders, and one or multiple payers. Both allocation lists must add up to the bill total.
- A member's net balance is **paid − share + repayments sent − repayments received**. Positive means money coming back; negative means money owed. Their own share is already deducted from what they paid on behalf of the group.
- For example, paying €60 toward a dinner while owing €24 gives a €36 credit. Receiving a €10 repayment leaves €26 to receive.
- Equal splits distribute leftover cents deterministically in trip member order. Persisted money always uses integer cents.
- Suggested transfers simplify the group's net balances, not necessarily the original payer-to-person debts. Partial repayments are supported. Recording a repayment does **not** transfer actual money.
- Expense edits use version checks; simultaneous edits cannot silently overwrite one another. Deleting an expense or repayment recalculates balances.
- The optional budget is a group-wide spending target, not a per-person limit.

## Sign-in and device consent

Email/password accounts need no external email provider. Passwords are salted and hashed with PBKDF2-SHA256, 100,000 iterations, and a random 128-bit salt. This respects [Cloudflare's hosted PBKDF2 limit](https://github.com/cloudflare/workerd/issues/1346); local workerd does not impose the same default cap. Tokens are cryptographically random; only token hashes are stored in D1. Sign-in is rate-limited by account and IP.

The hosted-runtime work factor is below [OWASP's recommended PBKDF2 cost](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2). This is a platform compatibility tradeoff, not equivalent password-cracking resistance. Strong, unique passwords remain important.

**Remember this device is unchecked by default.** Checking it explicitly permits an HttpOnly, SameSite=Lax login cookie for up to 365 days, with a matching server session. HTTPS adds `Secure`. Browsers may shorten cookie lifetimes; no website can promise literally permanent cookies.

Without consent, the necessary login cookie has no `Max-Age` or `Expires`, and the server session expires after 24 hours. Browser session restoration can retain session cookies according to browser settings. Account & privacy settings can grant or revoke persistence; changing the choice rotates the session token. Logout invalidates the server session and clears the cookie. No tracking cookies or local-storage tokens are used.

Emails serve as account identifiers; email verification and email-based password recovery are not included because no email provider is configured. Keep your password in a password manager.

## Checks and project structure

```sh
npm test
npm run preview -- --port 5191
```

`npm test` type-checks and builds the production bundle, then runs the cent-based ledger tests and API regressions in an isolated real Workers runtime with its own D1 database. The API harness enforces Cloudflare's production PBKDF2 cap before calling the real cryptographic implementation, so local workerd cannot hide an unsupported work factor. Tests do not touch local or remote trip data, and do not need Redis credentials. API coverage includes registration and password verification under that limit, consent rotation, HTTPS cookie attributes, membership isolation, guest claiming, currency preservation, partial repayments, and conflicting expense edits.

The source is organized by surface, not by speculative infrastructure layers:

- `src/`: React screens, native-dialog sheets, responsive styles, original Paris illustration.
- `shared/`: typed contracts and cent-based ledger calculations.
- `worker/`: same-origin API, authentication, D1 queries, and versioned Redis snapshots.
- `migrations/`: relational constraints, indexes, and cache-generation triggers.
- `public/`: self-hosted icons and asset security headers.

The production build includes local `.dev.vars` only for Wrangler preview, inside ignored `dist/worker/`. Wrangler secrets must be set separately for production. Never upload the entire build directory to a public file host.
