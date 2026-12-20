# Architecture and operations

## Project layout

| Path                            | Responsibility                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/app/[locale]`              | App Router pages and shared layout. Server Components render the site by default.         |
| `src/app/api`                   | Explicit Route Handlers for public reports, native reports, team actions and maintenance. |
| `src/features`                  | Feature-specific UI, browser requests and release-note parsing.                           |
| `src/components`                | Shared header, footer and language switcher.                                              |
| `src/lib`                       | Shared validation schemas and localization.                                               |
| `src/server`                    | Database, authentication, encryption, private storage, and GitHub data access.            |
| `supabase/migrations`           | Forward-only SQL migrations.                                                              |
| `scripts`                       | Migration, admin provisioning and isolated E2E startup.                                   |
| `tests` and `.github/workflows` | Unit and browser tests, plus CI for Developer and main.                                   |

The stack uses the App Router file conventions, a server-side data-access layer and Supabase policies as documented by the providers. [Next.js project structure](https://nextjs.org/docs/app/getting-started/project-structure) · [Next.js data security](https://nextjs.org/docs/app/guides/data-security) · [Supabase data security](https://supabase.com/docs/guides/database/secure-data)

## Host and data

Vercel Hobby serves the personal, non-commercial project. The Supabase integration provides PostgreSQL, Auth and a private Storage bucket free within the provider's limits. The Supabase Free plan has separate database and Storage quotas, and inactive projects may pause. Vercel public domains have HTTPS. The connections to Supabase use TLS and Supabase encrypts stored data. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel Postgres integrations](https://vercel.com/docs/postgres) · [Supabase integration](https://vercel.com/marketplace/supabase) · [Supabase pricing](https://supabase.com/pricing) · [Supabase security](https://supabase.com/security)

The browser sends the report as JSON and receives a reference plus short-lived upload grants for its reserved files. It uploads directly to Storage. This avoids routing the video through the Vercel function's 4.5 MB request limit. The API validates the stored object's MIME, byte count and binary format from a bounded sample before marking a file ready. Rejected files stay private with their storage reservations until cleanup. Up to two 6 MB images and one video are allowed, subject to a 25 MB total. Attachments are available to authenticated staff through expiring links and served for download. Deleting a report removes it and its attachments from the panel immediately. If its signed upload grants might still be open, the daily job removes the stored files after the grants have expired. [Vercel function limits](https://vercel.com/docs/functions/limitations) · [Supabase signed uploads](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl) · [OWASP file uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

Transport uses HTTPS. Text, contact and diagnostic payloads are additionally encrypted with AES-256-GCM, using a random nonce and the report ID as associated data. A different key generates HMAC identifiers for rate limits, session records and upload receipts. The database rejects access through public/authenticated Supabase REST roles. Team authentication uses Supabase Auth, a short-lived HttpOnly, Secure, SameSite=Strict cookie, a revocable session record and an explicit server-side allowlist. Write requests from the browser must originate on the same site. The text form includes a honeypot and validation. The [security audit](AUDITORIA-SEGURANCA.md) lists the database-backed API limits. [OWASP cryptographic storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)

Team actions such as status changes, attachment downloads and deletion are audited. The Vercel cron runs daily with a bearer secret and deletes expired reports, pending files, stale rate entries and expired audit records. Line up the Supabase data region with the Vercel execution region where available. [Vercel Cron](https://vercel.com/docs/cron-jobs)

## Production setup

1. Configure a Vercel **Next.js** project with Node 24 and a separate Supabase project. Deploy manually from the reviewed `main` checkout using `vercel deploy --prod`. GitHub is used for review and validation.
2. Set the server-only variables listed in [the sample environment](../.env.example). Use independent 32-byte random keys for AES and HMAC and keep a secure backup of the encryption key. Changing it without a data migration makes existing reports unreadable. Vercel's `POSTGRES_URL`, Supabase URL and server key aliases from the integration are supported.
3. Load the database owner connection and server variables from secure storage. Run `npm run db:migrate` to apply SQL and configure the private bucket. Set `TLT_RUNTIME_DB_PASSWORD` to 32 random bytes encoded in base64url and run `node scripts/runtime-role.mjs` to provision and verify the restricted database role. Set Vercel's sensitive `DATABASE_URL` to that role's connection string. For Supavisor, keep the project reference suffix on the username. Use `npm run admin:create -- team@example.com /secure/location/initial-credential.txt` to provision the first owner and store the file privately.
4. Validate the canonical domain, HTTPS, the current Windows download, BR/PT language routing, and the three histories. Verify with a test bug that text and attachments reach the restricted panel. Check a real PNG and a real video larger than 4.5 MB. Delete the synthetic test report in the panel when finished.
5. If the site uses a different canonical domain, update the launcher and game endpoints together prior to publishing those builds. Only publish client reporting once the production endpoint is accepting requests.

The app can serve the landing page and public notes while support is unconfigured. The support form and team sign-in show the unavailable state. The test storage route returns 404 on Vercel even if test environment variables are set.

## Native client contract

`POST /api/support/diagnostics` receives JSON matching the public schema in [contracts.ts](../src/lib/contracts.ts): random event ID, game or launcher component, locale, allowlisted code, optional hexadecimal system code and available versions. Repeating the same event ID does not duplicate a report. Native clients send after the player clicks. Full exception messages, logs, usernames, filesystem paths, credentials and screenshots are excluded from automatic diagnostics. Players can copy the same safe details or send more context through the web form. A process that closes before showing an error can only be reported by a component that remains open.

## Team access

The first owner is provisioned with `npm run admin:create`. Only owners can enroll a collaborator, grant permissions or suspend access. In the team dashboard, enter the collaborator's email, select the permissions and copy the invitation. Share the link privately. It expires in 48 hours and works once. The collaborator sets their own password and signs in through the same dashboard. Public registration can stay disabled in Supabase Auth.

Report reading includes the ability to download attachments. Triage and deletion are separate permissions and imply reading. Publishing site patch notes is independent. The API checks the current database grants for each authorized request, so permission changes and suspensions also apply to sessions that are already open.

When inviting collaborators, choose a permanent or single-use account. Both activate once through their invitation. A permanent account can sign in again. A single-use account claims its only permitted sign-in atomically in PostgreSQL. Its session lasts up to one hour and ends on sign-out, expiry or suspension. The server stores a keyed fingerprint of that session and verifies it on authorized requests. Existing accounts default to permanent.

To check the HTTPS production stack, set `TLT_OWNER_CREDENTIAL` to the private credential file and load the production environment from secure storage, then run `node scripts/smoke-production.mjs`. The script uploads a PNG and a video over 4.5 MB through the public form, compares downloaded file hashes, tests invitation activation and live permission changes, and removes the synthetic records. The isolated E2E suite compares invalid credentials for registered and unknown addresses. The production smoke test checks the generic error with a malformed address, which the site rejects before contacting Supabase Auth.

## Patch notes

Game and launcher releases use Markdown with sections headed `## Português (Brasil)` and `## English`, followed by one bullet per change. Keep the semantic version in the release title. The website combines repeat entries under the same version, sorts by version and refreshes release data without a deployment. Use the admin panel for a website release note, with equal numbers of Portuguese and English items. [GitHub Releases API](https://docs.github.com/en/rest/releases/releases)
