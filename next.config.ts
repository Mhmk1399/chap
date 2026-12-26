import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
};
module.exports = {
  allowedDevOrigins: ['192.168.1.103'],
}

export default nextConfig;
