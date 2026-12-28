# PC edition

The same app for one person on one Windows computer: no server, database, Docker, account or monthly cost. The hours are in a file, and the app opens in the browser from a shortcut. The code is in `local/`.

## What is different

- **No sign-in.** The program listens only on `127.0.0.1` and answers only to its own page. Whoever uses that Windows session, and any program running in it, can read and change the hours.
- **No activity log**, accounts or emails.
- It opens only on that computer.

## Install

It needs [Node.js](https://nodejs.org) 22.12 or newer, [pnpm](https://pnpm.io) 9 and Git.

```bash
git clone https://github.com/jpp910/open-timelogger.git
cd open-timelogger
pnpm install   # asks for DATABASE_URL: any value will do, this edition does not use it
pnpm local:build
pnpm local install "C:\Users\me\open-timelogger" --backups "\\nas\folder\open-timelogger"
```

This makes the folder below and two shortcuts on the desktop. Without `--backups` there are no copies, and the app says so. Other options: `--port`, `--language en`, `--time-zone`, `--no-shortcuts`.

| In the folder         | What it is                                                                    |
| --------------------- | ----------------------------------------------------------------------------- |
| `data\hours.json`     | The hours. `hours.previous.json` is the file before the last change.          |
| `data\config.json`    | Port, folder of the copies, language and where updates come from.             |
| `data\before-update\` | A copy from before each update.                                               |
| `versions\`           | The program, one folder per version. `version.json` says which one is in use. |
| `code\`               | The repository that updates are built from. Nothing here is yours.            |

Do not put this folder inside a repository, OneDrive or `AppData`.

## Copies

When the app opens and every hour, if something changed, a new copy goes to the chosen folder and is read again before it counts. If the copy fails, the app shows a notice and tries every minute. Copies are never deleted or replaced. They are not encrypted.

If the disk fails, what was logged since the last copy is lost: up to an hour, or more if the folder of the copies was out of reach.

## If the file is damaged or missing

The app says so and changes nothing. With the app closed, put back a copy:

```bash
node "C:\Users\me\open-timelogger\versions\VERSION\timelogger.mjs" stop "C:\Users\me\open-timelogger"
node "C:\Users\me\open-timelogger\versions\VERSION\timelogger.mjs" restore "C:\Users\me\open-timelogger" "\\nas\folder\open-timelogger\hours-DATE.json"
```

`VERSION` is in `version.json`. The copy is checked first, and what was there is kept as `hours.before-restore-DATE.json`.

## Update

The second shortcut gets the newest `main`, builds it, stops the program, makes a copy, and checks that the new version finds the same hours. Only then does it change. If anything fails, the version and the hours go back to what they were.

## Moving to the server version

`writeState` in `server/data/import.ts` puts a whole file of hours into an account.
