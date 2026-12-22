import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
};
module.exports = {
  allowedDevOrigins: ['192.168.70.104'],
}
export default nextConfig;
