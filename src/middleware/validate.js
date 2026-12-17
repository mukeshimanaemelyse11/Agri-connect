import { HttpError } from '../lib/http.js';

export function validate(schema, property = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[property]);
    if (!result.success) {
      return next(new HttpError(422, 'Validation failed', result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message
      }))));
    }
    if (property === 'query') {
      req.validatedQuery = result.data;
    } else {
      req[property] = result.data;
    }
    next();
  };
}
