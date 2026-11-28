/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@webgames/engine', '@webgames/ui'],
};

export default nextConfig;