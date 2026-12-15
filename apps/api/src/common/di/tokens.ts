/*
 * DI tokens. The build emits no decorator metadata (ADR-005, api plan §3.4), so Nest cannot infer
 * constructor parameter types: every injected parameter names its token with @Inject(...).
 * `explicit-inject.test.ts` fails if a provider or controller forgets one.
 */
export const API_CONFIG = Symbol.for('go-ship.api.config');
