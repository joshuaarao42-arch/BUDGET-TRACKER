import { getDeployStore, getStore } from '@netlify/blobs';
import serverless from 'serverless-http';
import { createBlobStore } from './blob-store.mjs';

const json = (status, body) => Response.json(body, { status });

// Deploy previews get their own empty data, so testing one never touches real accounts.
function openStore(context) {
  const options = { name: 'vault', consistency: 'strong' };
  const isPreview = ['deploy-preview', 'branch-deploy'].includes(context.deploy?.context);
  return isPreview ? getDeployStore(options) : getStore(options);
}

let run;

// Passes a Netlify request to the same Express app that `npm start` uses.
export async function handleRequest(request, context) {
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is not set. Add it in Netlify under Environment variables, then redeploy.');
    return json(503, { error: 'The server is not set up yet. JWT_SECRET is missing.' });
  }

  if (!run) {
    const { default: { createApp } } = await import('../app.js');
    run = serverless(createApp(createBlobStore(() => openStore(context))));
  }

  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers);
  // The limiter should count the address Netlify saw, not one the visitor can send.
  delete headers['x-forwarded-for'];

  const result = await run({
    httpMethod: request.method,
    path: url.pathname,
    queryStringParameters: Object.fromEntries(url.searchParams),
    headers,
    body: await request.text(),
    isBase64Encoded: false,
    requestContext: { identity: { sourceIp: context.ip } }
  }, {});

  const responseHeaders = new Headers(result.headers);
  for (const [name, values] of Object.entries(result.multiValueHeaders ?? {})) {
    responseHeaders.delete(name);
    for (const value of values) responseHeaders.append(name, value);
  }
  const body = [204, 304].includes(result.statusCode) ? null
    : result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body;
  return new Response(body, { status: result.statusCode, headers: responseHeaders });
}
