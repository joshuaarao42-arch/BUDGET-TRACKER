import { handleRequest } from '../handler.mjs';

export default handleRequest;

// Netlify runs many copies of a function and each one counts on its own, so the
// limits in app.js are not enough here. This one is enforced by Netlify itself.
export const config = {
  path: ['/api/auth/login', '/api/auth/register'],
  rateLimit: { windowLimit: 10, windowSize: 180, aggregateBy: ['ip', 'domain'] }
};
