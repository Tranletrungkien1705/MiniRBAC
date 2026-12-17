import { createHotEdgeAppHandler } from '../../_platform/vercel-edge/hotEdgeKit.mjs';

export const createRbacHandler = createHotEdgeAppHandler({
  appCode: 'minirbac',
  renderOrigin: 'https://minirbac-0tip.onrender.com',
  cachePaths: [
    { test: /^\/api\/(dashboard|roles|permissions|matrix)$/i, ttlSec: 30 },
    { test: /^\/api\/v1\/rbac\/screens/i, ttlSec: 45 },
  ],
  evictKeys: [
    'minirbac:get:/api/dashboard',
    'minirbac:get:/api/roles',
    'minirbac:get:/api/permissions',
    'minirbac:get:/api/matrix',
  ],
});

export default createRbacHandler();
