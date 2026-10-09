import { zodToJsonSchema } from 'zod-to-json-schema';
import authRoutes from './routes/auth.js';
import meRoutes from './routes/me.js';
import requestRoutes from './routes/requests.js';
import companyRoutes from './routes/company.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import publicRoutes from './routes/public.js';
import paymentRoutes from './routes/payments.js';
import marketRoutes from './routes/market.js';
import marketSellerRoutes from './routes/marketSeller.js';
import adminMarketRoutes from './routes/adminMarket.js';
import { requireAuth, requireVerifiedEmail } from './middleware/auth.js';

// توثيق OpenAPI 3.1 يُولّد من المسارات الفعلية: المسار، الطريقة، مخططات التحقق (Zod)، والصلاحيات المطلوبة.
// متاح على GET /api/docs/openapi.json ويمكن فتحه بأي أداة (Swagger Editor، Postman، Insomnia...).

const MOUNTS = [
  { prefix: '/api/auth', router: authRoutes, tag: 'Auth' },
  { prefix: '/api/me', router: meRoutes, tag: 'Account' },
  { prefix: '/api/requests', router: requestRoutes, tag: 'Service requests' },
  { prefix: '/api/company', router: companyRoutes, tag: 'Company dashboard' },
  { prefix: '/api/reports', router: reportRoutes, tag: 'Reports' },
  { prefix: '/api/market/seller', router: marketSellerRoutes, tag: 'Market — seller' },
  { prefix: '/api/market', router: marketRoutes, tag: 'Market' },
  { prefix: '/api/admin/market', router: adminMarketRoutes, tag: 'Admin — Market' },
  { prefix: '/api/admin', router: adminRoutes, tag: 'Admin' },
  { prefix: '/api', router: publicRoutes, tag: 'Public' },
  { prefix: '/api/payments', router: paymentRoutes, tag: 'Payment webhooks' },
];

function toJsonSchema(schema) {
  try {
    return zodToJsonSchema(schema, { target: 'openApi3', $refStrategy: 'none' });
  } catch {
    return { type: 'object' };
  }
}

function describeAccess(handlers, inherited) {
  let roles = inherited.roles;
  let auth = inherited.auth;
  let verified = false;
  for (const h of handlers) {
    if (h === requireAuth) auth = true;
    if (h === requireVerifiedEmail) verified = true;
    if (Array.isArray(h.roles)) {
      roles = h.roles;
      auth = true;
    }
  }
  return { auth, roles, verified };
}

let cached = null;
export function openApiDocument() {
  if (cached) return cached;
  const paths = {};
  for (const { prefix, router, tag } of MOUNTS) {
    let inherited = { auth: false, roles: null };
    for (const layer of router.stack) {
      if (!layer.route) {
        // middleware على مستوى الملف (مثل requireRole('company') أو requireAdmin)
        inherited = describeAccess([layer.handle], inherited);
        continue;
      }
      const handlers = layer.route.stack.map((l) => l.handle);
      const access = describeAccess(handlers, inherited);
      const schemas = handlers.find((h) => h.schemas)?.schemas || {};
      const openPath = `${prefix}${layer.route.path === '/' ? '' : layer.route.path}`.replace(/:([A-Za-z]+)/g, '{$1}') || '/';
      for (const method of Object.keys(layer.route.methods)) {
        const parameters = [];
        for (const [where, location] of [['params', 'path'], ['query', 'query']]) {
          const js = schemas[where] ? toJsonSchema(schemas[where]) : null;
          for (const [name, prop] of Object.entries(js?.properties || {})) {
            parameters.push({ name, in: location, required: location === 'path' || (js.required || []).includes(name), schema: prop });
          }
        }
        for (const m of openPath.matchAll(/\{(\w+)\}/g)) {
          if (!parameters.some((p) => p.in === 'path' && p.name === m[1])) parameters.push({ name: m[1], in: 'path', required: true, schema: { type: 'string' } });
        }
        const security = [];
        if (access.auth) security.push({ sessionCookie: [] });
        const notes = [];
        if (access.roles) notes.push(`Roles: ${access.roles.join(', ')}`);
        if (access.verified) notes.push('Requires a verified email');
        if (method !== 'get' && prefix !== '/api/payments') notes.push('Requires X-CSRF-Token header (double-submit cookie)');
        paths[openPath] ||= {};
        paths[openPath][method] = {
          tags: [tag],
          summary: `${method.toUpperCase()} ${openPath}`,
          description: notes.join('. ') || undefined,
          parameters: parameters.length ? parameters : undefined,
          requestBody: schemas.body ? { required: true, content: { 'application/json': { schema: toJsonSchema(schemas.body) } } } : undefined,
          security: security.length ? security : undefined,
          responses: {
            200: { description: 'OK' },
            400: { description: 'Bad request' },
            401: { description: 'Authentication required' },
            403: { description: 'Forbidden (role, ownership, CSRF or feature disabled)' },
            404: { description: 'Not found (also returned for resources you do not own)' },
            422: { description: 'Validation failed — error.fields lists field codes' },
            429: { description: 'Rate limited' },
          },
        };
      }
    }
  }
  cached = {
    openapi: '3.1.0',
    info: {
      title: 'Sallah (صلّح) API',
      version: '2.0.0',
      description:
        'REST API for the Sallah service marketplace. Errors are returned as { error: { code, ...details } } with stable codes the client translates. ' +
        'Authentication uses an HttpOnly session cookie; state-changing requests also need the X-CSRF-Token header (value of the sallah_csrf cookie).',
    },
    servers: [{ url: '/' }],
    components: { securitySchemes: { sessionCookie: { type: 'apiKey', in: 'cookie', name: 'sallah_sid' } } },
    paths,
  };
  return cached;
}
