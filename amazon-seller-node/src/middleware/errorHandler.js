import { ApiError } from '../utils/ApiError.js';

const UNIQUE_LABELS = { sku: 'SKU', orderId: 'Order ID', poNumber: 'PO number', email: 'Email' };
const CONNECTION_ERRORS = ['MongooseServerSelectionError', 'MongoServerSelectionError', 'MongoNetworkError', 'MongoNotConnectedError'];

function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (error.name === 'ValidationError') {
    const fields = Object.fromEntries(Object.entries(error.errors).map(([key, item]) => [key, item.message]));
    return new ApiError(400, Object.values(fields)[0] || 'Invalid data', fields);
  }
  if (error.name === 'CastError') return new ApiError(400, `Invalid value for ${error.path}`);
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern ?? {})[0];
    const message = `${UNIQUE_LABELS[field] ?? 'Value'} already exists`;
    return new ApiError(409, message, field ? { [field]: message } : undefined);
  }
  if (error.type === 'entity.parse.failed') return new ApiError(400, 'The request is not valid JSON');
  if (error.type === 'entity.too.large') return new ApiError(413, 'The request is too large');
  if (CONNECTION_ERRORS.includes(error.name) || /buffering timed out/.test(error.message)) {
    return new ApiError(503, 'The database connection was lost. Check MongoDB, then restart the server');
  }
  return null;
}

export const apiNotFound = (req, _res, next) => next(new ApiError(404, `No API route for ${req.method} ${req.originalUrl.split('?')[0]}`));

// Express recognises an error handler by its four parameters.
export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  const known = toApiError(error);
  if (!known) console.error('[error]', error);
  const { status, message, fields } = known ?? new ApiError(500, 'Something went wrong on the server');
  return res.status(status).json({ error: message, ...(fields && { fields }) });
}
