'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const download = require('./download');
const torrentParser = require('./torrent-parser');

module.exports = class DownloadManager {
  constructor(options = {}) {
    this._downloadsDir = options.downloadsDir || path.join(process.cwd(), 'downloads');
    this._jobs = new Map();
    this._clients = new Set();
    this._downloads = new Map(); // Store download handlers for control

    fs.mkdirSync(this._downloadsDir, { recursive: true });
  }

  start(torrent) {
    const id = crypto.randomUUID();
    const name = torrent.info.name.toString('utf8');
    const outputPath = this._buildOutputPath(name);
    const now = new Date().toISOString();
    const job = {
      id,
      name,
      outputPath,
      status: 'starting',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: torrentParser.sizeBytes(torrent),
      speedKbps: 0,
      peersConnected: 0,
      createdAt: now,
      updatedAt: now,
      error: null
    };

    this._jobs.set(id, job);
    this._broadcast(job);

    const run = download(torrent, outputPath, {
      onProgress: (update) => {
        const current = this._jobs.get(id);
        if (!current) return;

        Object.assign(current, update, {
          updatedAt: new Date().toISOString()
        });
        this._broadcast(current);
      }
    });

    // Store the download handler for control (pause/resume/stop)
    this._downloads.set(id, run);

    run.promise.catch((err) => {
      const current = this._jobs.get(id);
      if (!current) return;

      current.status = 'error';
      current.error = err.message;
      current.updatedAt = new Date().toISOString();
      this._broadcast(current);
    }).finally(() => {
      this._downloads.delete(id);
    });

    return job;
  }

  list() {
    return Array.from(this._jobs.values()).sort((a, b) => {
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }

  get(id) {
    return this._jobs.get(id) || null;
  }

  addClient(res) {
    this._clients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'snapshot', jobs: this.list() })}\n\n`);
  }

  removeClient(res) {
    this._clients.delete(res);
  }

  pause(id) {
    const job = this._jobs.get(id);
    const run = this._downloads.get(id);
    
    if (!job || !run) {
      return { error: 'Download not found' };
    }

    if (job.status === 'paused') {
      return { error: 'Already paused' };
    }

    job.status = 'paused';
    job.updatedAt = new Date().toISOString();
    
    if (run.pause) {
      run.pause();
    }
    
    this._broadcast(job);
    return { success: true };
  }

  resume(id) {
    const job = this._jobs.get(id);
    const run = this._downloads.get(id);
    
    if (!job || !run) {
      return { error: 'Download not found' };
    }

    if (job.status !== 'paused') {
      return { error: 'Download is not paused' };
    }

    job.status = 'downloading';
    job.updatedAt = new Date().toISOString();
    
    if (run.resume) {
      run.resume();
    }
    
    this._broadcast(job);
    return { success: true };
  }

  stop(id) {
    const job = this._jobs.get(id);
    const run = this._downloads.get(id);
    
    if (!job) {
      return { error: 'Download not found' };
    }

    job.status = 'stopped';
    job.updatedAt = new Date().toISOString();
    
    if (run && run.stop) {
      run.stop();
    }
    
    this._downloads.delete(id);
    this._broadcast(job);
    return { success: true };
  }

  delete(id, deleteFiles = false) {
    const job = this._jobs.get(id);
    const run = this._downloads.get(id);
    
    if (!job) {
      return { error: 'Download not found' };
    }

    // Stop the download if running
    if (run && run.stop) {
      run.stop();
    }

    // Delete the downloaded file if requested
    if (deleteFiles && job.outputPath) {
      try {
        if (fs.existsSync(job.outputPath)) {
          fs.unlinkSync(job.outputPath);
          console.log(`🗑️ Deleted file: ${job.outputPath}`);
        }
      } catch (err) {
        console.error(`Warning: Could not delete file ${job.outputPath}:`, err.message);
        // Continue deletion even if file deletion fails
      }
    }

    // Remove from jobs and downloads maps
    this._jobs.delete(id);
    this._downloads.delete(id);

    // Broadcast deletion to all clients by sending empty job event
    this._broadcast({ id, type: 'deleted' });
    
    return { success: true, deleted: true };
  }

  _broadcast(job) {
    const payload = `data: ${JSON.stringify({ type: 'job', job })}\n\n`;
    this._clients.forEach((client) => client.write(payload));
  }

  _buildOutputPath(name) {
    const ext = path.extname(name);
    const base = ext ? name.slice(0, -ext.length) : name;
    let candidate = path.join(this._downloadsDir, name);
    let counter = 1;

    while (fs.existsSync(candidate)) {
      candidate = path.join(this._downloadsDir, `${base}-${counter}${ext}`);
      counter++;
    }

    return candidate;
  }
};
