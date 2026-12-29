import { agentMetadata, isLocalHost } from '@pm-deck/shared';

/**
 * How agents (MCP) find out where to sign in: they look at the root of the domain, which only this app answers. The
 * addresses themselves are the API's (module `mcp`).
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const [doc, ...rest] = (await params).path;
  const api = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/+$/, '');
  const at = new URL(api);
  // Behind the proxy a request doesn't know its public address: live, the API shares the app's origin; locally only the port differs.
  const web = isLocalHost(at.hostname) ? `http://${req.headers.get('host') ?? 'localhost:3000'}` : at.origin;
  const meta = agentMetadata(web, api);
  const found =
    doc === 'oauth-protected-resource' && (!rest.length || rest.join('/') === 'api/mcp')
      ? meta.resource
      : (doc === 'oauth-authorization-server' || doc === 'openid-configuration') && !rest.length
        ? meta.server
        : null;
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' };
  return found ? Response.json(found, { headers }) : Response.json({ error: 'not_found' }, { status: 404, headers });
}
