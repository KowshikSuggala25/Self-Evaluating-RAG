import "./prepare-reader.mjs";
import { build } from 'vite';
import { readFile } from 'node:fs/promises';

const project = 'rag-systems-fe509';
const {hosting} = JSON.parse(await readFile('firebase.spark.json', 'utf8'));
if (hosting.site !== project || hosting.public !== 'dist') throw Error('Unexpected Hosting target');

// Use only the public Firebase web configuration. No cloud credentials are needed to build.
const response = await fetch('https://' + project + '.web.app/__/firebase/init.json', {
  redirect: 'error', signal: AbortSignal.timeout(20000)
});
if (!response.ok) throw Error('Firebase web configuration unavailable: ' + response.status);
const config = await response.json();
if (config.projectId !== project) throw Error('Firebase project mismatch');
const fields = {
  API_KEY: 'apiKey', AUTH_DOMAIN: 'authDomain', PROJECT_ID: 'projectId',
  STORAGE_BUCKET: 'storageBucket', MESSAGING_SENDER_ID: 'messagingSenderId', APP_ID: 'appId'
};
for (const [suffix, property] of Object.entries(fields)) {
  const value = config[property];
  if (typeof value !== 'string' || !value.trim()) throw Error('Missing Firebase field ' + property);
  process.env['FIREBASE_' + suffix] = value;
}
process.env.VITE_LOCAL_EXCERPTS = 'true';
await build({mode:'spark'});
