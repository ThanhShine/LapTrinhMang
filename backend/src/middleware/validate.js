const { BadRequestError } = require('../utils/errors');

function validateRequest(schema, target = 'body') {
  return (req, res, next) => {
    try {
      const dataToValidate = req[target];
      const parsed = schema.parse(dataToValidate);
      req[target] = parsed;
      next();
    } catch (err) {
      if (err.errors) {
        const details = err.errors.reduce((acc, current) => {
          const path = current.path.join('.');
          acc[path] = current.message;
          return acc;
        }, {});
        return next(new BadRequestError('Dữ liệu không hợp lệ', details));
      }
      next(new BadRequestError('Dữ liệu không hợp lệ'));
    }
  };
}

module.exports = validateRequest;
