import { headers } from "next/headers";

/**
 * Origin for links in auth emails. Deployed builds use configured values only,
 * because the request's Host header is chosen by the caller. `SITE_URL` wins;
 * Vercel's system variables cover deployments that don't set it.
 */
export async function siteOrigin(): Promise<string> {
  const configured = process.env.SITE_URL;
  if (configured) return new URL(configured).origin;

  const vercelHost =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : process.env.VERCEL_URL;
  if (vercelHost) return `https://${vercelHost}`;

  if (process.env.NODE_ENV === "production") {
    throw new Error("Set SITE_URL to this deployment's public origin.");
  }

  // Local dev: the port and hostname vary per worktree.
  const host = (await headers()).get("host") ?? "localhost:3000";
  return `http://${host}`;
}
