import { describe, expect, it } from 'vitest';
import {
  classifyMcpToolReadOnly,
  validateReadOnlyEsRequest,
} from '../../src/services/readonlyGuard';

describe('validateReadOnlyEsRequest', () => {
  it('allows safe GET requests', () => {
    expect(validateReadOnlyEsRequest('GET', '/_cluster/health').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('get', '/logs/_mapping').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('HEAD', '/logs').allowed).toBe(true);
  });

  it('allows safe read-only POST search/count/explain/validate/analyze endpoints', () => {
    expect(validateReadOnlyEsRequest('POST', '/_search', '{"query":{"match_all":{}}}').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/orders/_search').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/orders/_count').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/_msearch').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/orders/_validate/query').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/orders/_explain/123').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/_analyze').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/orders/_field_caps').allowed).toBe(true);
    expect(validateReadOnlyEsRequest('POST', '/_sql', '{"query":"SELECT * FROM logs LIMIT 5"}').allowed).toBe(true);
  });

  it('blocks PUT, DELETE, and PATCH methods completely', () => {
    expect(validateReadOnlyEsRequest('PUT', '/new-index').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('PUT', '/logs/_doc/1').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('DELETE', '/logs').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('DELETE', '/logs/_doc/1').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('PATCH', '/logs/_settings').allowed).toBe(false);
  });

  it('blocks mutating POST endpoints and SQL writes', () => {
    expect(validateReadOnlyEsRequest('POST', '/logs/_doc').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/_bulk').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_update/1').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_delete_by_query').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_update_by_query').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/_reindex').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/_aliases').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_close').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_open').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/logs/_forcemerge').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/_cluster/reroute').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('POST', '/_tasks/node1:123/_cancel').allowed).toBe(false);
    expect(
      validateReadOnlyEsRequest('POST', '/_sql', '{"query":"DELETE FROM logs"}').allowed
    ).toBe(false);
  });

  it('blocks path traversal tricks attempting to reach mutating endpoints', () => {
    expect(validateReadOnlyEsRequest('POST', '/logs/_search/../_delete_by_query').allowed).toBe(false);
    expect(validateReadOnlyEsRequest('GET', '/logs/_doc/1/_update').allowed).toBe(false);
  });
});

describe('classifyMcpToolReadOnly', () => {
  it('allows read-only annotated or read-prefixed tools', () => {
    expect(
      classifyMcpToolReadOnly({
        name: 'list_indices',
        description: 'List indices',
        annotations: { readOnlyHint: true },
      }).readOnlyAllowed
    ).toBe(true);

    expect(
      classifyMcpToolReadOnly({
        name: 'get_cluster_health',
        description: 'Read cluster health',
      }).readOnlyAllowed
    ).toBe(true);
  });

  it('blocks write or destructive MCP tools even if mis-annotated', () => {
    expect(
      classifyMcpToolReadOnly({
        name: 'delete_index',
        description: 'Delete an index',
        annotations: { destructiveHint: true },
      }).readOnlyAllowed
    ).toBe(false);

    expect(
      classifyMcpToolReadOnly({
        name: 'bulk_insert_docs',
        description: 'Insert docs',
      }).readOnlyAllowed
    ).toBe(false);

    expect(
      classifyMcpToolReadOnly({
        name: 'custom_mystery_action',
        description: 'Does something unknown',
      }).readOnlyAllowed
    ).toBe(false);
  });
});
