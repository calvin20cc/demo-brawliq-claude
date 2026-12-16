// Safe failure text for logs and the `data_export_requests.error` column (Story 5.8). Pure — no
// server-only imports, so it can be shared by the Server Action and the request helpers.
//
// Error messages from Postgres/Supabase can embed URLs (a signed URL is a bearer credential), user
// or request ids, emails or query parameters. We keep only the error NAME and a message with those
// stripped — never a cause chain, never the raw error object.

const URL_RE = /https?:\/\/\S+/gi;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function redact(text: string): string {
  return text.replace(URL_RE, "[url]").replace(UUID_RE, "[id]").replace(EMAIL_RE, "[email]");
}

export function describeFailure(err: unknown): string {
  return redact(err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
}
