# Image of the nightly job (backup and cleanup) and of the restore. Needs pg_dump of the server's version (18)
# and age, which encrypts the backups.
FROM node:26-alpine3.25
RUN apk add --no-cache postgresql18-client age && npm install -g pnpm@9.15.2
WORKDIR /app
COPY package.json pnpm-lock.yaml prisma.config.ts ./
COPY prisma ./prisma
# prisma.config.ts requires the variable; generating the client connects to no database.
RUN DATABASE_URL=postgresql://no-database pnpm install --frozen-lockfile
COPY . .
USER node
CMD ["pnpm", "jobs:nightly"]
