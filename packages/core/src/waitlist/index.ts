/**
 * @go-ship/core/waitlist — pure waitlist rules (ADR-004; docs/plans/marketing-app-architecture.md).
 * No I/O, no clock, no randomness, no crypto, no dependency on the rest of core: the only import
 * outside this folder is @go-ship/schemas (enforced by eslint.config.mjs and boundaries.test.ts).
 */
export * from './policy';
export * from './normalize-email';
export * from './status';
export * from './tokens';
export * from './consent';
export * from './registration';
export * from './flows';
export * from './public-response';
