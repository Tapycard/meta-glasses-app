// Turn any API error shape into a readable message.
// Handles plain strings, Error objects, { message }, { msg }, { error },
// { data: { message } } and validation errors like { detail: "..." | [{ msg, loc }] }.
export const getErrorMessage = (error, fallback = "") => {
  if (!error) return fallback;
  if (typeof error === "string") return error;

  const body = error.response?.data ?? error;
  const detail = body?.detail;
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((d) => {
        if (typeof d === "string") return d;
        const field = Array.isArray(d?.loc) ? d.loc[d.loc.length - 1] : null;
        return field ? `${field}: ${d?.msg}` : d?.msg;
      })
      .filter(Boolean)
      .join("\n");
  }
  if (typeof detail === "string") return detail;

  const candidates = [body?.message, body?.Message, body?.msg, body?.error, body?.data?.message, error.message];
  const found = candidates.find((c) => typeof c === "string" && c.trim());
  return found || fallback;
};
