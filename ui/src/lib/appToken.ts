/**
 * The local service injects a per-process session token into index.html for
 * mutation routes. Never store or log it; read it from the served page.
 */

type MetaDocument = {
  querySelector: (selector: string) => { getAttribute: (name: string) => string | null } | null;
};

export function readSrlToken(doc?: MetaDocument | null): string | null {
  const scope = doc ?? (typeof document !== 'undefined' ? (document as unknown as MetaDocument) : null);
  const meta = scope?.querySelector('meta[name="srl-token"]');
  const value = meta?.getAttribute('content')?.trim();
  return value || null;
}

/** The service requires the token on app mutations, on-request diagnostics and the patterns walk. */
export function needsSrlToken(path: string, method = 'GET'): boolean {
  return method.toUpperCase() === 'POST'
    && (path.startsWith('/api/app/')
      || /^\/api\/matches\/[^/]+\/diagnostics$/.test(path)
      || /^\/api\/coaching\/death-patterns\/analyse(?:\?|$)/.test(path));
}
