import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, Connect } from 'vite';
import { defineConfig } from 'vitest/config';

const PACK_MOUNT_PREFIX = '/__minishoot_pack__/';
const PACK_DIR_NAME = '.minishoot-assets';

const MIME_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
};

function createLocalAssetPackMiddleware(packRoot: string): Connect.NextHandleFunction {
  const normalizedRoot = path.resolve(packRoot);
  const rootPrefix = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : normalizedRoot + path.sep;

  return (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction): void => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith(PACK_MOUNT_PREFIX)) {
      next();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Method Not Allowed');
      return;
    }

    const queryIdx = rawUrl.indexOf('?');
    const pathPart = queryIdx >= 0 ? rawUrl.slice(0, queryIdx) : rawUrl;
    const encodedRel = pathPart.slice(PACK_MOUNT_PREFIX.length);

    let decodedRel: string;
    try {
      decodedRel = decodeURIComponent(encodedRel);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Request');
      return;
    }

    // Reject null bytes, leading slashes, Windows drive prefixes, or explicit traversal segments
    if (
      !decodedRel ||
      decodedRel.includes('\0') ||
      decodedRel.startsWith('/') ||
      decodedRel.startsWith('\\') ||
      /^[a-zA-Z]:/.test(decodedRel)
    ) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    const candidate = path.resolve(normalizedRoot, decodedRel);
    if (!candidate.startsWith(rootPrefix)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(candidate);
    } catch {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    if (!stat.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    const ext = path.extname(candidate).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-cache');

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(candidate);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  };
}

function minishootLocalPackPlugin(): Plugin {
  const packRoot = path.resolve(process.cwd(), PACK_DIR_NAME);
  return {
    name: 'krunked-minishoot-local-pack',
    configureServer(server) {
      server.middlewares.use(createLocalAssetPackMiddleware(packRoot));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createLocalAssetPackMiddleware(packRoot));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [minishootLocalPackPlugin()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    fs: {
      deny: [PACK_DIR_NAME],
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
