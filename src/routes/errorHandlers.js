// The last two stops of a request. The details go to the log in the terminal; the person
// gets one sentence, never a stack trace.
function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express knows an error handler by its four parameters.
function errorHandler(err, req, res, next) {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON' });
  }
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'The request could not be read' });
  }
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = { notFound, errorHandler };
