// Match the Express server's default port for local development.
const backend = 'http://127.0.0.1:4000';

export default {
  server: {
    proxy: {
      '/api': backend,
      '/uploads/audio': backend,
    },
  },
};
