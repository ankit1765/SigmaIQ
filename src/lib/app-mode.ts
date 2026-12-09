export type AppMode = "consumer" | "agent";

/** Agent View is the dashboard; every other page is the consumer app. */
export function isAgentPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}
