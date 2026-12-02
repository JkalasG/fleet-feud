import { defineConfig } from 'vite';
export default defineConfig({
  root: new URL('..', import.meta.url).pathname.slice(1),
  resolve: { alias: { '@devvit/web/client': new URL('./devvit-client.js', import.meta.url).pathname.slice(1) } },
  server: { port: 5199, strictPort: true },
});
