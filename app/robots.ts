import type { MetadataRoute } from "next";

/** A private tool: nothing here for search engines. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
