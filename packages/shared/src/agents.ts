/** Claude and other agents connected to COpresentation over MCP (API module `mcp`, page /agents). */

/** One connected agent of one person. */
export interface AgentConnection {
  id: string;
  /** app = signed in with OAuth (Claude's connectors, Claude Code…); key = a personal key. */
  kind: 'app' | 'key';
  name: string;
  createdAt: string;
  lastUsedAt?: string;
  /** Whose it is; only in the admins' list. */
  person?: string;
}

/** What the consent page shows about an agent asking to connect. */
export interface AgentRequest {
  name: string;
  /** Where the person is sent afterwards: a site, or an app on their own computer. */
  goesTo: string;
  local: boolean;
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** The discovery documents agents read before signing in (RFC 9728, RFC 8414). `web` = the app's origin, `api` = …/api. */
export function agentMetadata(web: string, api: string) {
  return {
    resource: {
      resource: `${api}/mcp`,
      resource_name: 'COpresentation',
      authorization_servers: [web],
      bearer_methods_supported: ['header'],
    },
    server: {
      issuer: web,
      authorization_endpoint: `${web}/connect`,
      token_endpoint: `${api}/oauth/token`,
      registration_endpoint: `${api}/oauth/register`,
      revocation_endpoint: `${api}/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      authorization_response_iss_parameter_supported: true,
    },
  };
}

export const isLocalHost = (hostname: string) => LOCAL_HOST.test(hostname);
