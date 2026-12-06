import { defineConfig } from '@playwright/test';
import base, { FULL_TABLES } from './playwright.config';

/**
 * The pictures of a full table of eight on every screen size (`npm run shots`). Each test opens
 * eight or nine browser pages, so two run at a time and no more.
 */
export default defineConfig({ ...base, testIgnore: [], testMatch: FULL_TABLES, workers: Math.min(2, Number(process.env.PW_WORKERS) || 2) });
