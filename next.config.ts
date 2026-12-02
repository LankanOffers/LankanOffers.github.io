import type { NextConfig } from "next";

// GitHub Pages serves project sites from https://<owner>.github.io/<repo>/.
// The deploy workflow sets NEXT_PUBLIC_BASE_PATH to "/<repo>" (or "" for a
// user/organisation site or a custom domain). Never hard-code the repo name.
const basePath = normaliseBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

function normaliseBasePath(value: string | undefined): string {
  if (!value || value === "/") return "";
  const withLeading = value.startsWith("/") ? value : `/${value}`;
  return withLeading.replace(/\/+$/, "");
}

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath,
  assetPrefix: basePath || undefined,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
