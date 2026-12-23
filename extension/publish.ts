/**
 * Sends the version in manifest.json to the Chrome Web Store when it is newer than what the store has: builds and zips it,
 * uploads it and submits it for review (API v2, https://developer.chrome.com/docs/webstore/using-api). Google publishes it
 * once the review passes. Run by .github/workflows/extension.yml; `--dry` stops before the upload.
 *
 * CWS_KEY: the JSON key of the service account; CWS_PUBLISHER, CWS_ITEM: the two IDs from the developer dashboard.
 */
import manifest from "./manifest.json";
import { pack } from "./pack";
import { nextStep, type StoreStatus } from "./src/store";

const { CWS_KEY, CWS_PUBLISHER, CWS_ITEM } = process.env;
if (!CWS_KEY || !CWS_PUBLISHER || !CWS_ITEM) {
  console.log("::notice::CWS_KEY, CWS_PUBLISHER or CWS_ITEM is not set: nothing sent to the Chrome Web Store");
  process.exit(0);
}

const API = "https://chromewebstore.googleapis.com", item = `v2/publishers/${CWS_PUBLISHER}/items/${CWS_ITEM}`;
const b64 = (x: string | ArrayBuffer) => Buffer.from(x as string).toString("base64url");

/** A one hour access token for the service account: a JWT signed with its key, exchanged at Google. */
async function accessToken(): Promise<string> {
  const key = JSON.parse(CWS_KEY!) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000), aud = "https://oauth2.googleapis.com/token";
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/chromewebstore", aud, iat: now, exp: now + 3600 }))}`;
  const der = Buffer.from(key.private_key.replace(/-----[^-]+-----|\s/g, ""), "base64");
  const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const signed = await crypto.subtle.sign(alg, await crypto.subtle.importKey("pkcs8", der, alg, false, ["sign"]), Buffer.from(body));
  const r = await fetch(aud, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${b64(signed)}` }) });
  if (!r.ok) throw new Error(`Google did not accept the key: HTTP ${r.status} ${await r.text()}`);
  return ((await r.json()) as { access_token: string }).access_token;
}

const token = await accessToken();
async function call<T>(method: string, path: string, body?: BodyInit): Promise<T> {
  const r = await fetch(`${API}/${path}`, { method, body, headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`${path.split(":").pop()}: HTTP ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}
const status = () => call<StoreStatus>("GET", `${item}:fetchStatus`);

const step = nextStep(manifest.version, await status());
if (step.do !== "publish") {
  console.log(`::${step.do === "stop" ? "warning" : "notice"}::${step.why}`);
  process.exit(0);
}
const { file, version } = await pack();
if (process.argv.includes("--dry")) {
  console.log(`Would send ${version}: ${file}`);
  process.exit(0);
}

let { uploadState } = await call<{ uploadState?: string }>("POST", `upload/${item}:upload`, Bun.file(file));
for (let i = 0; /IN_PROGRESS$/.test(uploadState ?? "") && i < 30; i++) {
  await Bun.sleep(10_000);
  uploadState = (await status()).lastAsyncUploadState;
}
if (uploadState !== "SUCCEEDED") throw new Error(`The upload of ${version} ended as ${uploadState}`);
const sent = await call<{ state?: string; warningInfo?: { warnings?: { reason?: string; description?: string }[] } }>("POST", `${item}:publish`, JSON.stringify({ publishType: "DEFAULT_PUBLISH" }));
for (const w of sent.warningInfo?.warnings ?? []) console.log(`::warning::${w.reason ?? ""} ${w.description ?? ""}`);
console.log(`::notice::Sent ${version} to the Chrome Web Store: ${sent.state}`);
