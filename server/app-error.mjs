/* No database imports here: School Box reuses this file and tutor-core.mjs. */
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const clean = (value, max = 120) => typeof value === "string" ? value.trim().slice(0, max) : "";
