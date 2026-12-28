# External services

What this code sends out, to whom and why. Which companies and regions an installation uses, and its data processing agreements, belong to whoever runs it and are kept outside this repository.

| Service                                         | What for                                      | What it receives                                                                              |
| ----------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Host (app, database, nightly job)               | Runs the app                                  | Everything the app keeps; IP addresses in its own technical logs                              |
| Bucket                                          | Keeps the backups                             | Encrypted backups; row counts and the random ids of deleted accounts, not encrypted           |
| [Resend](https://resend.com)                    | Sign-in codes, invitations, recovery, notices | The email address, and the code or link. Never hours or projects                              |
| [Have I Been Pwned](https://haveibeenpwned.com) | Refuses passwords already leaked              | The first 5 characters of the password's hash, without saying whose                           |
| GitHub Pages                                    | Serves the demo                               | The IP address of visitors, like any site. What they write in the demo stays in their browser |

No advertising, usage statistics or error tracking.
