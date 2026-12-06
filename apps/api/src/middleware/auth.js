import jwt from 'jsonwebtoken';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'mockhire-super-secret-jwt-key-change-in-production';
}

export function signSessionToken(payload, expiresIn = '12h') {
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

export function verifySessionToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export function extractBearerOrQueryToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim().length > 0) {
    return req.query.token.trim();
  }
  return null;
}

export function requireAuth(req, res, next) {
  const token = extractBearerOrQueryToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication token required' });
  }

  try {
    const decoded = verifySessionToken(token);
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function optionalAuth(req, _res, next) {
  const token = extractBearerOrQueryToken(req);
  if (token) {
    try {
      req.user = verifySessionToken(token);
    } catch {
      req.user = null;
    }
  }
  return next();
}
