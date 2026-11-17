import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';

export type Contract = BackendContractContent;

/** A pass reads a contract and may return a fixed copy (autofix) plus its findings. */
export type Pass = (c: Contract) => { contract?: Contract; findings: ValidationFinding[] };

export const finding = (
  pass: number,
  code: string,
  status: ValidationFinding['status'],
  message: string,
  subject = '',
): ValidationFinding => ({ pass, code, status, message, subject });

/** One `ok` line when a pass found nothing, so every pass is visible in the report. */
export const okIfEmpty = (pass: number, code: string, message: string, fs: ValidationFinding[]) =>
  fs.length ? fs : [finding(pass, code, 'ok', message)];

/** Deep copy for passes that fix things (contracts are plain JSON). */
export const clone = (c: Contract): Contract => structuredClone(c);

export const OWNED_NAME = /book|order|reserv|appointment|payment|offer|trip|cart|invoice|review/i;
export const CHECKOUT_OP = /checkout|book|order|reserv|purchase|appointment/i;
