export function postgresTls(
  url: string,
): false | "verify-full" | { ca: string; rejectUnauthorized: true };
