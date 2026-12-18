export const routeLimits = {
  login: { minutes: 15, client: 12, global: 250 },
  activation: { minutes: 30, client: 10, global: 80 },
  report: { minutes: 30, client: 8, global: 50 },
  diagnostic: { minutes: 15, client: 10, global: 40 },
  completion: { minutes: 30, client: 24, global: 180 },
  teamRead: { minutes: 1, client: 90, global: 600 },
  teamWrite: { minutes: 5, client: 25, global: 120 },
  attachmentRead: { minutes: 5, client: 30, global: 150 },
  invitations: { minutes: 30, client: 12, global: 50 },
  logout: { minutes: 5, client: 30, global: 180 },
  maintenance: { minutes: 5, client: 2, global: 3 },
} as const;
export type RouteLimit = keyof typeof routeLimits;
