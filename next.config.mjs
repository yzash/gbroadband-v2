/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config, { dev }) => {
    config.externals = [...(config.externals || []), 'better-sqlite3'];
    if (dev) {
      // The SQLite file lives under ./data and changes on every write; keep the
      // dev file-watcher from recompiling in a loop on those writes.
      config.watchOptions = {
        ...config.watchOptions,
        ignored: ['**/node_modules/**', '**/.next/**', '**/data/**'],
      };
    }
    return config;
  },
  experimental: {
    serverComponentsExternalPackages: ['better-sqlite3'],
  },
};
export default nextConfig;
