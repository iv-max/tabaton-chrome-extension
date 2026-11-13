// Uploads a store zip to the Chrome Web Store and submits it for review (Chrome Web Store API v2).
//   node tools/publish-store.mjs dist/tabaton-store-1.0.1.zip
// Needs TOKEN (an access token with the chromewebstore scope; in Actions it comes from
// google-github-actions/auth without any stored key). PUBLISH_TYPE: DEFAULT_PUBLISH (live after
// approval, the default) or STAGED_PUBLISH (waits for Publish in the dashboard). SUBMIT=false only
// uploads: the dashboard then shows the new package (and the justification boxes of any new
// permission), and a second run with SUBMIT on uploads the same zip again and submits it.
// Store texts, screenshots and permission justifications are not touched: they stay in the
// dashboard, and whatever is saved there as a draft goes for review together with the zip.
import { readFileSync } from 'node:fs';

const PUBLISHER = '70599e3b-e8cd-4ae8-a326-0285747abc67';
const ITEM = 'kfhljmejlgjfokachohpeeeighehhnbo';
const NAME = `publishers/${PUBLISHER}/items/${ITEM}`;
const API = 'https://chromewebstore.googleapis.com';

const zip = process.argv[2];
const token = process.env.TOKEN;
const publishType = process.env.PUBLISH_TYPE || 'DEFAULT_PUBLISH';
if (!zip || !token) {
  console.error('usage: TOKEN=… node tools/publish-store.mjs <zip>');
  process.exit(2);
}
const want = (zip.match(/(\d+\.\d+\.\d+)\.zip$/) || [])[1];
const auth = { Authorization: `Bearer ${token}` };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, url, body, headers = {}) {
  const res = await fetch(url, { method, headers: { ...auth, ...headers }, body });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  if (!res.ok) throw new Error(`${method} ${url.replace(API, '')} → ${res.status}\n${text}`);
  return json;
}

// 1. upload the package
console.log(`Uploading ${zip}${want ? ` (${want})` : ''}…`);
let up = await call('POST', `${API}/upload/v2/${NAME}:upload`, readFileSync(zip), { 'Content-Type': 'application/zip' });
console.log('upload:', JSON.stringify(up));

// 2. wait while the store unpacks it (at most ~5 minutes)
let state = String(up.uploadState || '');
for (let i = 0; /IN_PROGRESS/.test(state) && i < 60; i++) {
  await wait(5000);
  const st = await call('GET', `${API}/v2/${NAME}:fetchStatus`);
  state = String(st.lastAsyncUploadState || '');
  console.log('status:', state);
}
if (/FAIL|NOT_FOUND|IN_PROGRESS/.test(state) || (up.crxVersion && want && up.crxVersion !== want)) {
  throw new Error(`The upload did not go through (state ${state || 'unknown'}, version ${up.crxVersion || '?'})`);
}

if (process.env.SUBMIT === 'false') {
  console.log('Uploaded only, not submitted for review (SUBMIT=false).');
  process.exit(0);
}

// 3. submit for review
const pub = await call('POST', `${API}/v2/${NAME}:publish`, JSON.stringify({ publishType }), { 'Content-Type': 'application/json' });
console.log('publish:', JSON.stringify(pub));
console.log(`Submitted for review (${publishType}).`);
