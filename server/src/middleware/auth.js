import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { AppError } from './error.js';

/**
 * Verifies the httpOnly JWT cookie and attaches req.user = { id, email, name }.
 */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.token;
  if (!token) {
    throw new AppError(401, 'Authentication required');
  }

  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET);
  } catch {
    throw new AppError(401, 'Authentication required');
  }

  const user = await User.findById(payload.sub).select('email name').lean();
  if (!user) {
    throw new AppError(401, 'Authentication required');
  }

  req.user = {
    id: String(user._id),
    email: user.email,
    name: user.name,
  };
  next();
}
