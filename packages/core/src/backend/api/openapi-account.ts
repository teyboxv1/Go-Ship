import type { BackendContractContent } from '@go-ship/schemas';

/* The sign-in and health routes of an own server, for its OpenAPI document. */

type C = BackendContractContent;
type Json = Record<string, unknown>;

const post = (id: string, summary: string, body: Json | null, status: string): Json => ({
  post: {
    operationId: id,
    summary,
    tags: ['Account'],
    security: [],
    ...(body
      ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } }
      : {}),
    responses: {
      [status]: { description: 'OK' },
      '429': { description: 'Too many tries from this address: wait a minute.' },
      default: { description: 'Refused: wrong details, or the email is already used.' },
    },
    'x-go-ship-source': 'Sign in / sign up',
  },
});

const get = (id: string, summary: string, tag = 'Account'): Json => ({
  get: {
    operationId: id,
    summary,
    tags: [tag],
    security: [],
    responses: { '200': { description: 'OK' } },
    'x-go-ship-source': 'Sign in / sign up',
  },
});

/** The sign-in and health routes the server has besides the contract's operations. */
export function serverRoutes(c: C): Record<string, Json> {
  const text = { type: 'string' };
  const credentials = {
    email: { type: 'string', format: 'email' },
    password: { ...text, minLength: 8 },
  };
  const signIn = { type: 'object', properties: credentials, required: ['email', 'password'] };
  const signUp = {
    type: 'object',
    properties: { name: text, ...credentials },
    required: ['name', 'email', 'password'],
  };
  if (c.target === 'laravel')
    return {
      '/sanctum/csrf-cookie': get(
        'authCsrfCookie',
        'Sets the CSRF cookie: call it before any write.',
      ),
      '/api/auth/register': post('authSignUp', 'Create an account and sign in.', signUp, '201'),
      '/api/auth/login': post('authSignIn', 'Sign in.', signIn, '200'),
      '/api/auth/logout': post('authSignOut', 'Sign out.', null, '200'),
      '/api/auth/me': get('authSession', 'The signed-in account (401 when signed out).'),
    };
  return {
    '/api/auth/sign-up/email': post('authSignUp', 'Create an account and sign in.', signUp, '200'),
    '/api/auth/sign-in/email': post('authSignIn', 'Sign in.', signIn, '200'),
    '/api/auth/sign-out': post('authSignOut', 'Sign out.', { type: 'object' }, '200'),
    '/api/auth/get-session': get('authSession', 'The signed-in account, or null.'),
    '/api/health': get(
      'health',
      'The server is running (it does not check the database).',
      'Server',
    ),
  };
}
