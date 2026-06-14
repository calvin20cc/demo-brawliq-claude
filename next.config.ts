import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Fighter portraits are served from Supabase Storage (FighterAvatar, Story 1.5).
    // next/image rejects any remote host not allowlisted here, so without this every
    // real portrait throws at render time. `*` matches the per-project subdomain ref.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/**",
      },
    ],
  },
};

export default nextConfig;
