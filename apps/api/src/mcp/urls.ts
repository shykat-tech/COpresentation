/** Where people and agents reach us from outside. The API lives under /api of the web app's own address, except locally. */
export const webUrl = () => (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0].trim().replace(/\/+$/, '');

export const apiUrl = () => {
  const web = webUrl();
  return /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(web) ? `http://localhost:${process.env.PORT ?? 4000}/api` : `${web}/api`;
};

export const mcpUrl = () => `${apiUrl()}/mcp`;
