-- Accounts: Better Auth's four tables (test/auth.test.ts checks that they are what the installed version wants), then ours.
CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "name" text NOT NULL, "email" text NOT NULL UNIQUE, "emailVerified" integer NOT NULL, "image" text,
  "createdAt" date NOT NULL, "updatedAt" date NOT NULL, "role" text, "banned" integer, "banReason" text, "banExpires" date);
CREATE TABLE "session" ("id" text NOT NULL PRIMARY KEY, "expiresAt" date NOT NULL, "token" text NOT NULL UNIQUE, "createdAt" date NOT NULL, "updatedAt" date NOT NULL,
  "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "impersonatedBy" text);
CREATE TABLE "account" ("id" text NOT NULL PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text,
  "createdAt" date NOT NULL, "updatedAt" date NOT NULL);
CREATE TABLE "verification" ("id" text NOT NULL PRIMARY KEY, "identifier" text NOT NULL, "value" text NOT NULL, "expiresAt" date NOT NULL,
  "createdAt" date NOT NULL, "updatedAt" date NOT NULL);
CREATE INDEX "session_userId_idx" ON "session" ("userId");
CREATE INDEX "account_userId_idx" ON "account" ("userId");
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");

-- Personal tokens: only the hash of a token is kept. kind: 'full' reads everything its owner can, 'feed' reads the feeds only. Times are in ms.
CREATE TABLE token (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, tail TEXT NOT NULL,
  created INTEGER NOT NULL, used INTEGER);
CREATE INDEX token_user ON token (user_id, kind);
-- Requests for data per person and day (UTC): pages in the browser, and the extension, MCP clients and feed readers.
CREATE TABLE uses (user_id TEXT NOT NULL, day TEXT NOT NULL, web INTEGER NOT NULL DEFAULT 0, token INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
CREATE INDEX uses_day ON uses (day);
-- Login codes sent, to limit them. The address and the visitor are kept as hashes only.
CREATE TABLE codes (at INTEGER NOT NULL, address TEXT NOT NULL, visitor TEXT NOT NULL, ok INTEGER NOT NULL, error TEXT);
CREATE INDEX codes_at ON codes (at);
