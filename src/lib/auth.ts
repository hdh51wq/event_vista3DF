import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error(
    'Missing JWT_SECRET. Add it to .env.local (see env.example) before running the app.'
  );
}

export const hashPassword = async (password: string) => bcrypt.hash(password, 12);
export const comparePassword = (password: string, hash: string) => bcrypt.compare(password, hash);

// Tokens never expire: sessions last forever (user request, 2026-12-06).
// Note: a leaked token stays valid until JWT_SECRET is changed, and tokens
// issued before this change still carry their original 7-day expiry.
export const signToken = (payload: any) =>
  jwt.sign(payload, JWT_SECRET);

export const verifyToken = (token: string) =>
  jwt.verify(token, JWT_SECRET);

export const getUserIdFromRequest = (req: Request) => {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyToken(token) as { id: string };
    return decoded.id;
  } catch (error) {
    return null;
  }
};
