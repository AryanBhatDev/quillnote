/** Where Playwright's servers listen. Override with PW_PORT when several checkouts run e2e at once (reuseExistingServer would hit the wrong app). */
export const PORT = Number(process.env.PW_PORT ?? 3100);

/** Static exports, served as the real hosting serves them. See scripts/build-exports.mjs. */
export const SITE_PORT = PORT + 1;
export const VERSIONS_PORT = PORT + 2;
export const SITE_URL = `http://localhost:${SITE_PORT}`;
export const VERSIONS_URL = `http://localhost:${VERSIONS_PORT}`;
