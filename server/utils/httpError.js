// A small error type that carries an HTTP status code. Route code throws it
// (e.g. `throw new HttpError(404, 'Item not found')`) and the central error
// handler turns it into a clean JSON response.
class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

module.exports = HttpError;
