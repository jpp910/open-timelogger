# Hosting

These notes work for any host with Node and PostgreSQL.

| Part        | What                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App         | `pnpm build` and `pnpm start`. Before each release, `pnpm exec prisma migrate deploy`. Health check at `/api/health`.                                                    |
| PostgreSQL  | Version 18 (the backup image has the tools of that version). Do not open it to the internet.                                                                             |
| Nightly job | `backups/Dockerfile`, once a day: encrypted backup, removal of backups older than 30 days, and of activity older than 12 months. On Mondays it emails how the week went. |
| Bucket      | Private, S3-compatible, for the backups (`BACKUP_S3_*`). Better with a different company from the database.                                                              |
| Resend      | Sends the sign-in codes, invitations and backup notices. **Without it nobody can sign in.**                                                                              |
| Demo        | `pnpm demo:build` makes a static site in `demo/dist`. Any static host will do.                                                                                           |

The variables are explained in `.env.example`.

## First account

There is no open registration. After the tables exist, run once:

```bash
pnpm account:invite-admin you@example.com en
```

It prints a link that works once, for 7 days. Open it and choose the password. That account invites the others, in the account menu, **People**.

## Before opening it to other people

- Generate a new `BETTER_AUTH_SECRET` and keep the secrets only on the host.
- Confirm that your proxy replaces the `X-Real-IP` header sent by the visitor.
- Fill in `PRIVACY_CONTACT` (who is responsible for the data and how to reach them) and `PRIVACY_HOSTING` (company and region of the app, the database and the backups), and read the privacy notice in the app: it describes this code, not your installation.
- You are responsible for the data (GDPR): agreements with the host, the email service and the bucket, and the retention periods.

## Requests about personal data

Each person exports and deletes their own data in **Account**. For someone who cannot sign in, once you are sure of who is asking:

- `pnpm --silent account:export person@example.com > file.json`
- `pnpm account:delete person@example.com`

The name and the email are changed in the database. What each external service receives is in [SERVICES.md](SERVICES.md).

## Backups

They are encrypted with [age](https://github.com/FiloSottile/age). The server only has the public key, so whoever gets into it cannot open them. **Losing the private key means losing the backups.**

1. On your own computer: `age-keygen -o private-key.txt`. Keep that file away from the server and the repository.
2. Put the public key (it starts with `age1`) in `BACKUP_PUBLIC_KEY`, on the nightly job.
3. Run the job once and see that the files appear in the `backups/` folder of the bucket.
4. Protect the bucket against whoever gets hold of its key, which can also delete: turn on versions, or a lock against deletion for 30 days, if the provider has them, and keep a second copy somewhere else.
5. Download the file in `proof/` and open it: `age -d -i private-key.txt <file>`. If you can read the phrase, your key opens the backups.

## Restoring

Always into a **new, empty database**; the commands refuse any other. You need `pg_restore` 18 and `age`, or the image in `backups/Dockerfile`.

1. Set `RESTORE_TARGET_URL` (the new database), `RESTORE_IDENTITY_FILE` (the private key file), `DATABASE_URL` (the app's database, if it still answers) and the `BACKUP_S3_*` variables.
2. `pnpm backup:restore` restores the latest backup (or the one in `RESTORE_KEY`) and compares it with the original.
3. `pnpm backup:prepare` ends every session and deletes again the accounts that were deleted after the backup. **Never skip it.** The list of deleted accounts goes to the bucket once a night: if the app's database no longer answers, accounts deleted since the last night, or disabled since the backup, come back. The command lists who can sign in: go through it before opening the app. Passwords changed since the backup go back to the old ones.
4. Point the app to the new database.

Test a restore before you need one.
