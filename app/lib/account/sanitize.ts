// Safe failure text for logs and the `data_export_requests.error` column (Story 5.8). Pure — no
// server-only imports, so it can be shared by the Server Action and the request helpers.
//
// Error messages from Postgres/Supabase can embed URLs (a signed URL is a bearer credential), user
// or request ids, emails or query parameters. We keep only the error NAME and a message with those
// stripped — never a cause chain, never the raw error object.

// Any scheme (https://, postgres://user:pass@host, s3://…): a connection string is a credential too.
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

// Credentials and infrastructure details that show up in driver/HTTP error text.
const JWT_RE = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const KEY_RE = /\bsb_(?:secret|publishable)_[\w-]+/gi;
const BEARER_RE = /\bBearer\s+[\w.~+/=-]+/gi;
const IPV4_RE = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;
const SUPABASE_HOST_RE = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.supabase\.(?:co|com|net)\b/gi;

// Hard cap on what the regexes ever see: a multi-hundred-KB error body must not make redaction slow.
const MAX_REDACT_INPUT = 8_192;

export function redact(text: string): string {
  const input = text.length > MAX_REDACT_INPUT ? text.slice(0, MAX_REDACT_INPUT) : text;
  return input
    .replace(URL_RE, "[url]")
    .replace(JWT_RE, "[token]")
    .replace(KEY_RE, "[key]")
    .replace(BEARER_RE, "Bearer [token]")
    .replace(SUPABASE_HOST_RE, "[host]")
    .replace(IPV4_RE, "[ip]")
    .replace(UUID_RE, "[id]")
    .replace(EMAIL_RE, "[email]");
}

export function describeFailure(err: unknown): string {
  return redact(err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
}
