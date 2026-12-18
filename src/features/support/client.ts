export class ClientError extends Error {}

export async function jsonRequest<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const result = await fetch(path, {
    method,
    cache: "no-store",
    redirect: "error",
    ...(data === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  });
  const body = await result.json();
  if (!result.ok) throw new ClientError(body.error);
  return body as T;
}
