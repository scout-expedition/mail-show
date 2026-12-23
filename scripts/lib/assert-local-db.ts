const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Returns the host a postgres URL connects to. Throws on forms where the host
 * we read could differ from the one the driver uses. Error messages never
 * include the URL, which carries the password.
 */
export function databaseHost(databaseUrl: string): string {
  if (
    !/^postgres(ql)?:\/\//i.test(databaseUrl) ||
    /[\s\p{Cc}]/u.test(databaseUrl)
  ) {
    throw new Error("DATABASE_URL is not a valid postgres:// URL.");
  }

  // postgres.js extracts multi-host lists with its own string parsing, which
  // disagrees with URL when the authority holds "," "#" or a second "@".
  const authority = databaseUrl.split("://")[1].split(/[?/]/)[0];
  if (/[,#]/.test(authority) || authority.split("@").length > 2) {
    throw new Error(
      "DATABASE_URL has an ambiguous host (multiple hosts, or an unencoded , # or @ in the credentials)."
    );
  }

  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is not a valid postgres:// URL.");
  }

  for (const key of url.searchParams.keys()) {
    if (/^host(addr|name)?$/i.test(key)) {
      throw new Error(
        `DATABASE_URL sets "${key}" as a query parameter, which can override its host.`
      );
    }
  }
  // With no host the driver falls back to PGHOST.
  if (!url.hostname) throw new Error("DATABASE_URL has no host.");
  return url.hostname.toLowerCase();
}

/** Throws unless the URL targets this machine. Returns the host. */
export function assertLocalDb(
  databaseUrl: string,
  { allowRemote = false }: { allowRemote?: boolean } = {}
): string {
  const host = databaseHost(databaseUrl);
  if (!allowRemote && !LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to run against non-local database host "${host}".`);
  }
  return host;
}
