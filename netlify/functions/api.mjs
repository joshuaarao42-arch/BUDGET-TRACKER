import { handleRequest } from '../handler.mjs';

export default handleRequest;

export const config = {
  path: '/api/*',
  excludedPath: ['/api/auth/login', '/api/auth/register']
};
