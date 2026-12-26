import type { AstroIntegration } from 'astro';

/** All other pages also open without .html on the dev server, but it doesn't know /index. */
export const indexAddress = (): AstroIntegration => ({
  name: 'index-address',
  hooks: {
    'astro:server:setup': ({ server }) => {
      server.middlewares.use((request, _, next) => {
        request.url = request.url?.replace(/^\/index(?=$|\?)/, '/');
        next();
      });
    },
  },
});
