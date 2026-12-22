import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  // Writes learn/x/index.html, which every static host can serve without extra rules.
  trailingSlash: true,
  pageExtensions: ["ts", "tsx", "mdx"],
  reactStrictMode: true,
};

export default createMDX({})(config);
