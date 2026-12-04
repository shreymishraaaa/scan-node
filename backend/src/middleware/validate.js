const AppError = require('../utils/AppError');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      return next(new AppError(400, `Invalid request ${source}`, parsed.error.issues));
    }
    if (source === 'query') req.validatedQuery = parsed.data;
    else req[source] = parsed.data;
    return next();
  };
}

module.exports = {
  body: (schema) => validate(schema, 'body'),
  params: (schema) => validate(schema, 'params'),
  query: (schema) => validate(schema, 'query'),
};
