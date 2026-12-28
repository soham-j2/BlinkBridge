import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function serveMediaPipeStatic(): Plugin {
  const mimeTypes: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.wasm': 'application/wasm',
    '.task': 'application/octet-stream'
  };

  return {
    name: 'serve-mediapipe-static',
    configureServer(server) {
      server.middlewares.use('/mediapipe', (req, res, next) => {
        const cleanUrl = (req.url ?? '/').split('?')[0];
        const filePath = path.join(process.cwd(), 'public', 'mediapipe', cleanUrl);
        if (!filePath.startsWith(path.join(process.cwd(), 'public', 'mediapipe'))) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath);
          res.setHeader('Content-Type', mimeTypes[ext] ?? 'application/octet-stream');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    }
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), serveMediaPipeStatic()],
  worker: {
    format: 'es'
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/health': 'http://127.0.0.1:8000',
      '/ws': {
        target: 'ws://127.0.0.1:8000',
        ws: true
      }
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});

