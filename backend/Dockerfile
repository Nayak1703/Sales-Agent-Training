# --- Build stage -----------------------------------------------------
FROM node:20-alpine AS builder

# openssl is required by the Prisma schema engine binary on Alpine.
RUN apk add --no-cache openssl

WORKDIR /app

# Install ALL deps (incl. devDeps) so we can compile TypeScript + run prisma generate.
COPY package.json package-lock.json* ./
RUN npm ci

# Copy schema first so prisma generate has what it needs even if app source changes
COPY prisma ./prisma
RUN npx prisma generate

# Copy the rest of the source and build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- Runtime stage ---------------------------------------------------
FROM node:20-alpine AS runtime

# Same openssl requirement at runtime: prisma migrate deploy runs the engine.
RUN apk add --no-cache openssl

WORKDIR /app

# Only production deps in the final image
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Prisma client + compiled JS + schema (schema is needed by `prisma migrate deploy` at boot)
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma

# uploads/ is a mount point in Dokploy; pre-create so a missing volume doesn't crash boot.
RUN mkdir -p /app/uploads

EXPOSE 4000

# Run schema migrations against the live DB, then start the server.
# If migrations fail (e.g. transient DB blip on first boot) the container exits
# and Dokploy restarts it — exactly the behaviour we want.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
