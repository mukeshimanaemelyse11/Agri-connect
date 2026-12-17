import { ZodError } from 'zod';
import { HttpError } from '../lib/http.js';

export function notFound(req, res) {
  res.status(404).json({
    success: false,
    error: { message: `Route not found: ${req.method} ${req.path}` }
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let status = error instanceof HttpError ? error.status : Number(error.status) >= 400 && Number(error.status) < 500 ? Number(error.status) : 500;
  let message = error instanceof HttpError ? error.message : status < 500 ? error.message : 'Internal server error';
  let details = error instanceof HttpError ? error.details : undefined;

  if (error instanceof ZodError) {
    status = 422;
    message = 'Validation failed';
    details = error.issues;
  } else if (error.code === 'ER_DUP_ENTRY') {
    status = 409;
    message = 'A record with the provided unique value already exists';
  } else if (error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === 'ER_ROW_IS_REFERENCED_2') {
    status = 422;
    message = 'The referenced record does not exist or is still in use';
  }

  if (status >= 500) console.error(error);
  const errorBody = { message };
  if (details) errorBody.details = details;
  res.status(status).json({ success: false, error: errorBody });
}
