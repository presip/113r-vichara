import { api } from "./api";

/**
 * Builds a base URL suitable for sharing with OTHER devices — join links,
 * the presenter view link, etc. `window.location.origin` is wrong for
 * this: it reflects whatever address the CURRENT browser used to reach
 * this page, which is often `localhost` when the host is looking at
 * their own dashboard on the machine running the server. Swap in the
 * server-reported LAN IP instead, keeping the current protocol/port
 * (the web app's own port doesn't change based on how it was reached).
 */
let cached: string | null = null;

export async function getShareableBaseUrl(): Promise<string> {
  if (cached) return cached;
  try {
    const info = await api.getServerInfo();
    const port = window.location.port ? `:${window.location.port}` : "";
    cached = `${window.location.protocol}//${info.lan_ip}${port}`;
  } catch {
    cached = window.location.origin; // fallback if the lookup itself fails
  }
  return cached;
}
