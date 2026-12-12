import { Router } from 'express';
import { z } from 'zod';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { requireAuth, signSessionToken } from '../middleware/auth.js';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email('Valid email address required').max(254),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  targetRole: z.string().trim().min(2).max(64).optional(),
  target_role: z.string().trim().min(2).max(64).optional()
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address required'),
  password: z.string().min(1, 'Password is required')
});

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return timingSafeEqual(keyBuf, derivedBuf);
}

function serializeUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    targetRole: row.target_role || 'SDE-1',
    createdAt: row.created_at
  };
}

export function createAuthRouter({ pool }) {
  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid registration details', details: parsed.error.flatten() });
      }

      const fullName = parsed.data.fullName || parsed.data.full_name;
      if (!fullName) {
        return res.status(400).json({ error: 'Full name is required' });
      }
      const email = parsed.data.email.toLowerCase();
      const targetRole = parsed.data.targetRole || parsed.data.target_role || 'SDE-1';

      const existing = await pool.query(`SELECT id FROM users WHERE email = $1`, [email]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }

      const passwordHash = hashPassword(parsed.data.password);
      const insertRes = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, target_role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, full_name, email, target_role, created_at`,
        [fullName, email, passwordHash, targetRole]
      );

      const user = serializeUser(insertRes.rows[0]);
      const token = signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        targetRole: user.targetRole,
        role: 'candidate',
        isGuest: false
      });

      return res.status(201).json({ token, user });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid email and password are required' });
      }

      const email = parsed.data.email.toLowerCase();
      const userRes = await pool.query(
        `SELECT id, full_name, email, password_hash, target_role, created_at
         FROM users
         WHERE email = $1`,
        [email]
      );

      if (userRes.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const row = userRes.rows[0];
      if (!verifyPassword(parsed.data.password, row.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const user = serializeUser(row);
      const token = signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        targetRole: user.targetRole,
        role: 'candidate',
        isGuest: false
      });

      return res.json({ token, user });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      if (req.user?.isGuest || !req.user?.userId) {
        return res.status(401).json({ error: 'Authenticated user account required' });
      }

      const userRes = await pool.query(
        `SELECT id, full_name, email, target_role, created_at
         FROM users
         WHERE id = $1`,
        [req.user.userId]
      );

      if (userRes.rows.length === 0) {
        return res.status(404).json({ error: 'User profile not found' });
      }

      return res.json({ user: serializeUser(userRes.rows[0]) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
