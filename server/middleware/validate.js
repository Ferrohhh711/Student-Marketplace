// Validates request body / query / params against zod schemas.
// Anything that doesn't match is rejected with a 400 before the route runs,
// and the route only ever sees clean, correctly-typed data in `req.valid`.
//
// This is also our main defence against "NoSQL injection": an attacker sending
// { "phone": { "$ne": null } } instead of a string simply fails validation.
const { z } = require('zod');

function validate(schemas) {
    return (req, res, next) => {
        req.valid = {};
        for (const part of ['params', 'query', 'body']) {
            if (!schemas[part]) continue;
            const result = schemas[part].safeParse(req[part] ?? {});
            if (!result.success) return next(result.error);
            req.valid[part] = result.data;
        }
        next();
    };
}

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

module.exports = { validate, objectId };
