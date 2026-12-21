export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) => new ApiError(400, message, fields);
export const notFound = (what) => new ApiError(404, `${what} not found`);
export const conflict = (message, fields) => new ApiError(409, message, fields);
