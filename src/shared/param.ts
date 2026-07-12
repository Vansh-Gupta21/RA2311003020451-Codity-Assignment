import { prisma } from './db';
/**
 * Utility to extract a route parameter as a guaranteed string.
 * Express v5 types params as `string | string[]`, but route params
 * are always a single string in practice.
 */
export function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}
