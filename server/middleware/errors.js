const { ZodError } = require('zod');
const HttpError = require('../utils/httpError');
const env = require('../config/env');

function notFound(req, res) {
    res.status(404).json({ message: 'Not found' });
}

// One place that turns every kind of error into a safe JSON response.
// Internal details (stack traces, database messages) are logged on the
// server but never sent to the browser, where attackers could read them.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    if (err instanceof ZodError) {
        return res.status(400).json({
            message: err.issues[0]?.message || 'Invalid input',
            fields: err.issues.map(i => ({ field: i.path.join('.'), message: i.message })),
        });
    }
    if (err instanceof HttpError) {
        return res.status(err.status).json({ message: err.message, ...(err.details && { details: err.details }) });
    }
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request too large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON' });
    if (err.name === 'MulterError') return res.status(400).json({ message: err.message });
    if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid id' });
    if (err.code === 11000) return res.status(409).json({ message: 'That already exists' });

    if (!env.isTest) console.error('Unhandled error:', err);
    res.status(500).json({ message: 'Something went wrong' });
}

module.exports = { notFound, errorHandler };
