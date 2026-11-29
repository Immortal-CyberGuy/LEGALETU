import react from '@vitejs/plugin-react';

// Match the Express server's default port for local development.
const backend = 'http://127.0.0.1:4000';

export default {
  plugins: [react()],
  server: {
    proxy: {
      '/api': backend,
      '/socket.io': { target: backend, ws: true },
      '/health': backend,
      '/uploads/audio': backend,
    },
  },
};
