import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    // The Anchor client references Node's fs for a CLI-only wallet helper; browsers never call it.
    resolveAlias: {
      fs: { browser: "./src/lib/empty.ts" },
    },
  },
};

export default nextConfig;
