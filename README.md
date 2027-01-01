# Open Timelogger

A small web app to log your hours by project and know what to invoice: a stopwatch, a price per hour for each billing period, and what each day, week, month and period is worth.

**[Try the demo](https://jpp-works.github.io/open-timelogger/)**: it opens without signing up, with made-up data. Everything stays in your browser.

https://github.com/user-attachments/assets/242f2e0a-6608-41d0-880f-3281666a5372

The interface comes in Portuguese and English, on phones and computers. It is one of a set of small tools with the same look, with [Open Transcriber](https://github.com/jpp-works/open-transcriber).

> **How this project is kept.** I use it for my own work. Ideas and bugs are welcome in the [issues](https://github.com/jpp-works/open-timelogger/issues), but there is no promise of replies, deadlines or security updates. Read [Before real use](#before-real-use).

## What it does

- **Hours:** start and stop the stopwatch, or write the hours by hand. One stopwatch at a time, and it keeps counting with the page closed. Work that goes past midnight is split by day.
- **Projects:** a code, a name, a colour and the first billing period. Nothing else is needed.
- **Billing periods:** each one has its own start, end and price, all adjustable. The next one can be created by itself. Before a change touches hours already logged, the app shows how many and how the value changes.
- **Invoiced periods** are closed: their hours and price do not change unless you reopen them.
- **Costs** by day, week, month or billing period, with charts, and a CSV file to go with the invoice.
- **Accounts:** by invitation. Each person sees only their own hours, administrators included. Anyone can export everything they have, or delete their account.

The costs of a month, with the hours of each day by project:

![Costs of a month, with the hours of each day by project](docs/images/month-en.png)

Prices are in euros. The seconds of a period are added, rounded to hours with two decimals and then multiplied by the price.

## Only for you, on one Windows computer

The [PC edition](docs/LOCAL.md) opens from a shortcut and keeps the hours in a file, with copies in a folder you choose. No database, no sign-in, no monthly cost.

## Install it on your computer

You need [Node.js 22](https://nodejs.org), [pnpm 9](https://pnpm.io/installation) and [Docker](https://www.docker.com/products/docker-desktop/), which runs the database.

```bash
git clone https://github.com/jpp-works/open-timelogger.git
cd open-timelogger
cp .env.example .env
pnpm install
```

Put a random secret in `BETTER_AUTH_SECRET`, in `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Then start the database, create the tables and the sample data, and run the app:

```bash
pnpm db:up
pnpm exec prisma migrate deploy
pnpm db:seed
pnpm dev
```

Open http://localhost:3002/en and sign in with `dev@example.test` and the password in `tests/e2e/constants.ts`. The app asks for a code: in development no email goes out, and the code is in the last line of `.outbox/emails.jsonl`. The sample account is in Portuguese; you change the language in **Account** (_Conta_).

To run only the demo: `pnpm demo:dev`.

## Tests

```bash
pnpm lint
pnpm typecheck
pnpm exec playwright install chromium   # once, installs the test browser
pnpm test:all                           # every test; Docker must be running
```

`pnpm testes` runs the same and opens a visual report. GitHub runs the tests on every change.

## Before real use

Do your own review first. Some points to know:

- **Emails:** without an email service ([Resend](https://resend.com)) the sign-in codes do not arrive and nobody can sign in.
- **Whoever runs the server** can technically read the database. The app does not show them other people's hours, but the data is not encrypted against them.
- **IP address:** the attempt limits trust the `X-Real-IP` header. Your proxy must replace whatever the visitor sends.
- **Leaked passwords:** when someone chooses a password, the first 5 characters of its hash go to Have I Been Pwned. Never the password.
- **Sample data:** never run `pnpm db:seed` in a real installation: it deletes everything first.

The [hosting guide](docs/HOSTING.md) explains what is needed, the backups and how to restore them. The [rules of the calculations](docs/RULES.md) say exactly how each value is worked out. To report a security problem, see [SECURITY.md](SECURITY.md).

## How it is built

Next.js, TypeScript, PostgreSQL with Prisma, Better Auth, Tailwind CSS and shadcn/ui.

| Folder               | What it has                                                           |
| -------------------- | --------------------------------------------------------------------- |
| `core`               | The rules of hours, periods and prices, used by the app and the demo  |
| `app`, `components`  | Pages and interface                                                   |
| `server`             | Accounts, database access, email and backups                          |
| `messages`           | Every text of the interface, in Portuguese and English                |
| `demo`               | The demo: the same screens, with the data in the browser              |
| `prisma`             | Database schema and migrations                                        |
| `backups`, `scripts` | Encrypted backups, nightly job and commands                           |
| `tests`              | Browser and database tests; the others are next to the code they test |

It was developed with the help of Claude, by Anthropic.

## Licence

[MIT](LICENSE): you can use, copy, change and sell it, as long as you keep the copyright notice. The code comes without any warranty. The parts by other authors are in the [third-party notices](THIRD-PARTY-NOTICES.md).
