import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const isProd = process.env.NODE_ENV === 'production';
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(repoRoot, 'storage'));

const DEV_SECRET = 'dev-only-insecure-session-secret-change-me';
const sessionSecret = process.env.SESSION_SECRET ?? DEV_SECRET;
if (isProd && sessionSecret === DEV_SECRET) {
  throw new Error('SESSION_SECRET must be set in production.');
}

export interface AppConfig {
  port: number;
  host: string;
  isProd: boolean;
  /** Folder for the SQLite file and uploaded photos. */
  dataDir: string;
  dbFile: string;
  templatesDir: string;
  webDistDir: string;
  sessionSecret: string;
  maxUploadBytes: number;
  maxPhotosPerOwner: number;
}

export const config: AppConfig = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '127.0.0.1',
  isProd,
  dataDir,
  dbFile: process.env.DB_FILE ?? path.join(dataDir, 'photo-book.db'),
  templatesDir: path.join(repoRoot, 'templates'),
  webDistDir: path.join(repoRoot, 'apps', 'web', 'dist'),
  sessionSecret,
  maxUploadBytes: 20 * 1024 * 1024,
  maxPhotosPerOwner: 500,
};
