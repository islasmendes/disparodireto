/**
 * API key estilo Evolution (AUTHENTICATION_API_KEY).
 * Se API_KEY estiver vazio, libera (dev local).
 */
export function apiKeyAuth(req, res, next) {
  const expected = process.env.API_KEY || '';
  if (!expected) return next();

  const header =
    req.header('apikey') ||
    req.header('x-api-key') ||
    req.header('authorization')?.replace(/^Bearer\s+/i, '');

  if (header !== expected) {
    return res.status(401).json({ success: false, error: 'API key inválida' });
  }
  return next();
}
