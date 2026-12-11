import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  serverExternalPackages: ['ssh2', 'undici'],
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  webpack(config) {
    config.resolve.alias['@'] = path.join(root, 'src');
    return config;
  },
};
