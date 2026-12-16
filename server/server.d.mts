import type { Server } from 'node:http';

export interface DemoServerOptions {
  distDir?: string;
  modelDir?: string;
  modelBaseUrl?: string;
  weightsPath?: string;
  mmprojPath?: string;
  matomoUrl?: string;
  matomoSiteId?: string;
  matomoFetch?: typeof globalThis.fetch;
}

export function buildCspHeader(modelBaseUrl?: string): string;
export function createDemoServer(options?: DemoServerOptions): Server;
