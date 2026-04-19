'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const torrentParser = require('./src/torrent-parser');
const DownloadManager = require('./src/download-manager');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const manager = new DownloadManager();

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
    const pathname = requestUrl.pathname;

    if (req.method === 'GET' && pathname === '/api/downloads') {
      return sendJson(res, 200, { jobs: manager.list() });
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      return handleEvents(req, res);
    }

    if (req.method === 'POST' && pathname === '/api/downloads') {
      const body = await readJson(req);
      if (!body.torrentData) {
        return sendJson(res, 400, { error: 'torrentData is required' });
      }

      let torrent;
      try {
        const torrentBuffer = Buffer.from(body.torrentData, 'base64');
        torrent = torrentParser.decode(torrentBuffer);
      } catch (err) {
        return sendJson(res, 400, { error: 'Invalid torrent file' });
      }

      const job = manager.start(torrent);
      return sendJson(res, 201, { job });
    }

    // Pause endpoint
    if (req.method === 'POST' && pathname.startsWith('/api/downloads/') && pathname.endsWith('/pause')) {
      const id = pathname.split('/')[3];
      const result = manager.pause(id);
      if (result.error) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    }

    // Resume endpoint
    if (req.method === 'POST' && pathname.startsWith('/api/downloads/') && pathname.endsWith('/resume')) {
      const id = pathname.split('/')[3];
      const result = manager.resume(id);
      if (result.error) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    }

    // Stop endpoint
    if (req.method === 'POST' && pathname.startsWith('/api/downloads/') && pathname.endsWith('/stop')) {
      const id = pathname.split('/')[3];
      const result = manager.stop(id);
      if (result.error) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    }

    // Delete endpoint
    if (req.method === 'DELETE' && pathname.startsWith('/api/downloads/')) {
      const id = pathname.split('/')[3];
      const body = await readJson(req);
      const deleteFiles = body.deleteFiles === true;
      const result = manager.delete(id, deleteFiles);
      if (result.error) {
        return sendJson(res, 400, result);
      }
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET') {
      return serveStatic(pathname, res);
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Web UI running at http://${HOST}:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use. Kill the process or use a different port.`);
    console.error(`Try: lsof -i :${PORT} | grep LISTEN | awk '{print $2}' | xargs kill -9`);
  } else {
    console.error('❌ Server error:', err.message);
  }
  process.exit(1);
});

function handleEvents(req, res) {
  res.writeHead(200, {
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream'
  });

  manager.addClient(res);
  req.on('close', () => manager.removeClient(res));
}

function serveStatic(pathname, res) {
  const staticPath = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(path.join(PUBLIC_DIR, staticPath));

  if (!safePath.startsWith(PUBLIC_DIR)) {
    return sendJson(res, 403, { error: 'Forbidden' });
  }

  fs.readFile(safePath, (err, file) => {
    if (err) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    const ext = path.extname(safePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(file);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}
