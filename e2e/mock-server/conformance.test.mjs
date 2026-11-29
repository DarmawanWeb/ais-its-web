// The mock gateway stays faithful to the real API (FEATURE_GUIDE §10): every GET route it serves
// for a path of a service's openapi.json answers what that document promises — required members
// present, no undocumented members, primitive types and enums as declared. Runs where the
// service checkouts are next to the web app (central repository); skipped elsewhere.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

import { http, passthrough } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';

import { resolveApiTargets } from '../../scripts/api-targets.mjs';

const { found } = resolveApiTargets();
// vitest runs from the project root (import.meta.url is not a file URL under jsdom).
const SERVER = resolve(process.cwd(), 'e2e/mock-server/server.mjs');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** The mock gateway as `pnpm e2e:mock` runs it (own process: real module loading). */
async function startGateway() {
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, MOCK_PORT: String(port) },
    stdio: 'ignore',
  });
  const url = `http://localhost:${port}`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      if ((await fetch(`${url}/health`)).ok) return { url, close: () => child.kill() };
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  throw new Error('mock gateway did not start');
}
/** Path parameters of the probes (demo vessel and year); ids come from the list of the path. */
const SAMPLE = { mmsi: '525005223', year: '2026' };

/** Problems of `value` against an OpenAPI 3.0 schema (subset used by the services). */
export function schemaProblems(doc, schema, value, at = 'body', out = []) {
  if (!schema) return out;
  if (schema.$ref) {
    return schemaProblems(
      doc,
      doc.components.schemas[schema.$ref.split('/').pop()],
      value,
      at,
      out,
    );
  }
  if (value === null) {
    const nullable =
      schema.nullable || (schema.oneOf ?? schema.anyOf ?? []).some((s) => s.nullable);
    if (!nullable) out.push(`${at}: null is not allowed`);
    return out;
  }
  if (schema.allOf) {
    for (const part of schema.allOf) schemaProblems(doc, part, value, at, out);
    return out;
  }
  const options = schema.oneOf ?? schema.anyOf;
  if (options) {
    const results = options.map((option) => schemaProblems(doc, option, value, at, []));
    if (!results.some((problems) => problems.length === 0)) {
      out.push(`${at}: matches no variant (${results.map((problems) => problems[0]).join(' | ')})`);
    }
    return out;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    out.push(`${at}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
  }
  if (schema.type === 'object' || schema.properties) {
    if (typeof value !== 'object' || Array.isArray(value)) {
      out.push(`${at}: expected an object`);
      return out;
    }
    const properties = schema.properties ?? {};
    for (const name of schema.required ?? []) {
      if (!(name in value)) out.push(`${at}.${name}: missing`);
    }
    for (const [name, member] of Object.entries(value)) {
      if (properties[name]) schemaProblems(doc, properties[name], member, `${at}.${name}`, out);
      else if (typeof schema.additionalProperties === 'object')
        schemaProblems(doc, schema.additionalProperties, member, `${at}.${name}`, out);
      else if (!schema.additionalProperties && Object.keys(properties).length > 0)
        out.push(`${at}.${name}: not in the document`);
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) out.push(`${at}: expected an array`);
    else
      value
        .slice(0, 50)
        .forEach((item, i) => schemaProblems(doc, schema.items, item, `${at}[${i}]`, out));
  } else if (schema.type === 'string' && typeof value !== 'string') {
    out.push(`${at}: expected a string`);
  } else if ((schema.type === 'number' || schema.type === 'integer') && typeof value !== 'number') {
    out.push(`${at}: expected a number`);
  } else if (schema.type === 'boolean' && typeof value !== 'boolean') {
    out.push(`${at}: expected a boolean`);
  }
  return out;
}

describe.skipIf(found.length === 0)('mock gateway conformance with the services’ OpenAPI', () => {
  let gateway;
  let token;
  beforeAll(async () => {
    server.use(http.all('http://localhost:*', () => passthrough()));
    gateway = await startGateway();
    server.use(http.all(`${gateway.url}/*`, () => passthrough()));
    const login = await fetch(`${gateway.url}/api/v2/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@ais-its.local', password: 'ChangeMe123!' }),
    });
    token = (await login.json()).accessToken;
  });
  afterAll(() => gateway?.close());

  it('answers every documented GET it serves with the documented 200 body', async () => {
    // The unit tests' MSW server intercepts every request: let the mock gateway's through.
    server.use(http.all(`${gateway.url}/*`, () => passthrough()));
    const problems = [];
    let checked = 0;
    const ids = new Map();
    for (const { name, spec } of found) {
      const doc = JSON.parse(readFileSync(spec, 'utf8'));
      for (const [path, operations] of Object.entries(doc.paths)) {
        const schema = operations.get?.responses?.['200']?.content?.['application/json']?.schema;
        if (!schema) continue;
        let url = path;
        let resolvable = true;
        for (const [, param] of path.matchAll(/\{(\w+)\}/g)) {
          const value = SAMPLE[param] ?? ids.get(path.split('/{')[0]);
          if (!value) resolvable = false;
          else url = url.replace(`{${param}}`, value);
        }
        if (!resolvable) continue;
        const response = await fetch(`${gateway.url}${url}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status !== 200 || !response.headers.get('content-type')?.includes('json'))
          continue; // not mocked (404 problem) or not applicable to the demo data
        const body = await response.json();
        const id = body?.data?.[0]?.id ?? (Array.isArray(body) ? body[0]?.id : undefined);
        if (id && !path.includes('{')) ids.set(path, id);
        checked += 1;
        const found = [
          ...new Set(schemaProblems(doc, schema, body).map((p) => p.replace(/\[\d+\]/g, '[]'))),
        ];
        problems.push(...found.slice(0, 5).map((problem) => `${name} GET ${url}: ${problem}`));
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  }, 60_000);
});

describe('schemaProblems', () => {
  const doc = {
    components: {
      schemas: {
        Item: {
          type: 'object',
          required: ['id', 'kind'],
          properties: {
            id: { type: 'string' },
            kind: { type: 'string', enum: ['a', 'b'] },
            note: { type: 'string', nullable: true },
          },
        },
      },
    },
  };
  const item = { $ref: '#/components/schemas/Item' };

  it('reports missing, undocumented and mistyped members', () => {
    expect(schemaProblems(doc, item, { id: 'x', kind: 'a', note: null })).toEqual([]);
    expect(schemaProblems(doc, item, { id: 1, kind: 'c', extra: true })).toEqual([
      'body.id: expected a string',
      'body.kind: "c" is not one of a, b',
      'body.extra: not in the document',
    ]);
    expect(schemaProblems(doc, { type: 'array', items: item }, [{ kind: 'b' }])).toEqual([
      'body[0].id: missing',
    ]);
  });
});
