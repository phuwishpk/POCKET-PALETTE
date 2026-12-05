import type { TestInfo } from '@playwright/test';

/**
 * The screen size a project stands for. The Safari projects are the iPad and the phone once more,
 * in another browser: what is expected of a size is expected of them too.
 */
export const sizeOf = (info: TestInfo): string => info.project.name.replace(/-safari$/, '');
