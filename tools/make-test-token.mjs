#!/usr/bin/env node
// LOCAL TESTING ONLY. Makes a fake "Cloudflare Access" sign-in token so the admin page can be
// tested on this computer (http://127.0.0.1:8787) without real Cloudflare Access.
// The Worker only accepts these test keys on 127.0.0.1 / localhost (never on the real website).
//
// Usage:
//   node tools/make-test-token.mjs                     prints a token for admin@example.com
//   node tools/make-test-token.mjs --email x@y.com     another email
//   node tools/make-test-token.mjs --expired           a token that ran out an hour ago
//   node tools/make-test-token.mjs --aud other         a token for a different Access app
//   node tools/make-test-token.mjs --dev-vars          (re)writes .dev.vars with local test settings
//   node tools/make-test-token.mjs --jwks              prints the ACCESS_TEST_JWKS line only
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const keyDir = join(root, "tools", ".keys"); // gitignored
const privPath = join(keyDir, "test-access-private.pem");
const KID = "fresheye-local-test-key";
const ISS = "https://fresheye-test.cloudflareaccess.com";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const has = (name) => process.argv.includes(name);

function loadKey() {
  if (!existsSync(privPath)) {
    mkdirSync(keyDir, { recursive: true, mode: 0o700 });
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    writeFileSync(privPath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  }
  const privateKey = createPrivateKey(readFileSync(privPath));
  return { privateKey, publicKey: createPublicKey(privateKey) };
}

function jwks(publicKey) {
  const jwk = publicKey.export({ format: "jwk" });
  return JSON.stringify({ keys: [{ kty: "RSA", kid: KID, alg: "RS256", use: "sig", n: jwk.n, e: jwk.e }] });
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function makeToken(privateKey, { email, aud, expired }) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", kid: KID, typ: "JWT" };
  const payload = {
    aud: [aud],
    email,
    iss: ISS,
    sub: "local-test-user",
    type: "app",
    iat: expired ? now - 9 * 3600 : now,
    nbf: expired ? now - 9 * 3600 : now,
    exp: expired ? now - 3600 : now + 8 * 3600,
  };
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = sign("sha256", Buffer.from(data), privateKey); // RSASSA-PKCS1-v1_5
  return `${data}.${b64url(signature)}`;
}

const { privateKey, publicKey } = loadKey();

if (has("--dev-vars")) {
  // Local test values only. Turnstile keys are Cloudflare's public "always passes" test keys.
  const lines = [
    "# LOCAL TEST VALUES ONLY (made by tools/make-test-token.mjs). Never use these on the real website.",
    "ACCESS_TEAM_DOMAIN=fresheye-test",
    "ACCESS_AUD=test-aud",
    "ADMIN_EMAILS=admin@example.com",
    "TURNSTILE_SITE_KEY=1x00000000000000000000AA",
    "TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA",
    `ACCESS_TEST_JWKS='${jwks(publicKey)}'`,
    "",
  ];
  const devVars = join(root, ".dev.vars");
  writeFileSync(devVars, lines.join("\n"), { mode: 0o600 });
  chmodSync(devVars, 0o600);
  console.error("Wrote .dev.vars (local test values).");
}

if (has("--jwks")) {
  console.log(`ACCESS_TEST_JWKS='${jwks(publicKey)}'`);
} else {
  console.log(
    makeToken(privateKey, {
      email: arg("--email", "admin@example.com"),
      aud: arg("--aud", "test-aud"),
      expired: has("--expired"),
    }),
  );
}
