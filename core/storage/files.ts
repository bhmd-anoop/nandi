/**
 * NANDI Framework — Pluggable File Storage & Attachment Subsystem
 * Pure Node.js implementation: zero external dependencies.
 * 
 * Invariants:
 * 1. Path Traversal Guard: Prevents directory escape attacks via path normalization.
 * 2. Hash Integrity: Computes SHA-256 checksums for deduplication and corruption detection.
 * 3. Safe Filenames: Sanitizes filenames removing control characters and shell escapes.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';

export interface FileMetadata {
  id: string;
  original_name: string;
  sanitized_name: string;
  mime_type: string;
  size_bytes: number;
  hash_sha256: string;
  storage_key: string;
  uploaded_at: string;
  uploader_id?: string;
  is_public?: boolean;
}

export interface IFileStorageAdapter {
  save(filename: string, buffer: Buffer, mimeType: string, options?: { uploader_id?: string; is_public?: boolean }): Promise<FileMetadata>;
  get(storageKey: string): Promise<Buffer | null>;
  getStream(storageKey: string): Promise<Readable | null>;
  delete(storageKey: string): Promise<boolean>;
  exists(storageKey: string): Promise<boolean>;
}

export class LocalFileStorageAdapter implements IFileStorageAdapter {
  private baseDir: string;
  private metadataStore = new Map<string, FileMetadata>();

  constructor(baseDir: string = './uploads') {
    this.baseDir = path.resolve(baseDir);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  public getBaseDir(): string {
    return this.baseDir;
  }

  private sanitizeFilename(filename: string): string {
    return path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  private resolveSafePath(storageKey: string): string {
    const safeKey = storageKey.replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, safeKey);
    if (resolved !== this.baseDir && !resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error(`E_PATH_TRAVERSAL: Access outside base directory denied: ${storageKey}`);
    }
    return resolved;
  }

  public async save(
    filename: string,
    buffer: Buffer,
    mimeType: string,
    options: { uploader_id?: string; is_public?: boolean } = {}
  ): Promise<FileMetadata> {
    const sanitized = this.sanitizeFilename(filename);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const id = `file_${crypto.randomBytes(12).toString('hex')}`;
    const ext = path.extname(sanitized) || '.bin';
    const datePrefix = new Date().toISOString().slice(0, 7); // YYYY-MM
    const storageKey = path.join(datePrefix, `${hash.slice(0, 16)}_${sanitized}`);
    const filePath = this.resolveSafePath(storageKey);

    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(filePath, buffer);

    const metadata: FileMetadata = {
      id,
      original_name: filename,
      sanitized_name: sanitized,
      mime_type: mimeType || 'application/octet-stream',
      size_bytes: buffer.length,
      hash_sha256: hash,
      storage_key: storageKey,
      uploaded_at: new Date().toISOString(),
      uploader_id: options.uploader_id,
      is_public: options.is_public ?? false
    };

    this.metadataStore.set(id, metadata);
    this.metadataStore.set(storageKey, metadata);

    return metadata;
  }

  public async get(storageKeyOrId: string): Promise<Buffer | null> {
    const meta = this.metadataStore.get(storageKeyOrId);
    const key = meta ? meta.storage_key : storageKeyOrId;
    const filePath = this.resolveSafePath(key);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath);
  }

  public async getStream(storageKeyOrId: string): Promise<Readable | null> {
    const meta = this.metadataStore.get(storageKeyOrId);
    const key = meta ? meta.storage_key : storageKeyOrId;
    const filePath = this.resolveSafePath(key);
    if (!fs.existsSync(filePath)) return null;
    return fs.createReadStream(filePath);
  }

  public async delete(storageKeyOrId: string): Promise<boolean> {
    const meta = this.metadataStore.get(storageKeyOrId);
    const key = meta ? meta.storage_key : storageKeyOrId;
    const filePath = this.resolveSafePath(key);
    if (!fs.existsSync(filePath)) return false;
    fs.unlinkSync(filePath);
    if (meta) {
      this.metadataStore.delete(meta.id);
      this.metadataStore.delete(meta.storage_key);
    }
    return true;
  }

  public async exists(storageKeyOrId: string): Promise<boolean> {
    const meta = this.metadataStore.get(storageKeyOrId);
    const key = meta ? meta.storage_key : storageKeyOrId;
    try {
      const filePath = this.resolveSafePath(key);
      return fs.existsSync(filePath);
    } catch {
      return false;
    }
  }

  public getMetadata(idOrKey: string): FileMetadata | undefined {
    return this.metadataStore.get(idOrKey);
  }
}
