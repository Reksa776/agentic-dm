/**
 * Standard auth errors. `handleRouteError` maps these to 401/403/404 so route
 * handlers can throw instead of repeating response plumbing.
 */

export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor(message = "Sesi tidak valid atau belum login") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;

  constructor(message = "Tidak punya akses ke resource ini") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Used for a clientId the user is not a member of. Deliberately 404 so the API
 * never reveals that another tenant exists.
 */
export class NotFoundError extends Error {
  readonly status = 404;

  constructor(message = "Resource tidak ditemukan") {
    super(message);
    this.name = "NotFoundError";
  }
}
