const express = require('express');
const session = require('express-session');
const path = require('path');
const authRoutes = require('./routes/authRoutes');
const labRoutes = require('./routes/labRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const suggestionRoutes = require('./routes/suggestionRoutes');
const githubRoutes = require('./routes/githubRoutes');
const healthRoutes = require('./routes/healthRoutes');
const { notFound, errorHandler } = require('./routes/errorHandlers');

const app = express();

// EJS setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
// A request without a body is an empty one, so that routes can always read from it.
app.use((req, res, next) => {
  req.body = req.body || {};
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// Before the session: a health check needs none.
app.use('/', healthRoutes);

// In production the app sits behind the host's HTTPS proxy.
const inProduction = process.env.NODE_ENV === 'production';
if (inProduction) {
  app.set('trust proxy', 1);
}

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && process.env.NODE_ENV !== 'test') {
  throw new Error('SESSION_SECRET is not set');
}

app.use(session({
  secret: sessionSecret || 'test-secret-only-for-tests',
  resave: false,
  saveUninitialized: false,
  // 'auto' marks the cookie Secure whenever the request came over HTTPS.
  cookie: { httpOnly: true, sameSite: 'lax', secure: inProduction ? 'auto' : false }
}));

// Global view variables
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

// Routes
app.use('/', authRoutes);
app.use('/', labRoutes);
app.use('/', bookingRoutes);
app.use('/', suggestionRoutes);
app.use('/', githubRoutes);

// Root redirect
app.get('/', (req, res) => {
  res.redirect('/labs');
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
