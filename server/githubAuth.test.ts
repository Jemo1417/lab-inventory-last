import test from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import {
  escapeHtml,
  getGithubRepoDetailsHandler,
  githubCallbackHandler,
  isValidGithubSegment,
  parseCookies,
} from "./githubAuth";

function createMockResponse() {
  const state = {
    statusCode: 200,
    body: null as unknown,
    clearedCookies: [] as string[],
  };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    send(payload: unknown) {
      state.body = payload;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
    clearCookie(name: string) {
      state.clearedCookies.push(name);
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

test("parseCookies safely decodes valid cookies and handles malformed percent encoding", () => {
  const parsed = parseCookies("gh_token=abc%20123; broken=%E0%A4%A; empty=");
  assert.equal(parsed.gh_token, "abc 123");
  assert.equal(parsed.broken, "%E0%A4%A");
  assert.equal(parsed.empty, "");
});

test("escapeHtml neutralizes HTML control characters", () => {
  assert.equal(
    escapeHtml(`<script>alert("xss"&'1')</script>`),
    "&lt;script&gt;alert(&quot;xss&quot;&amp;&#39;1&#39;)&lt;/script&gt;"
  );
});

test("isValidGithubSegment blocks traversal and malformed repository segments", () => {
  assert.equal(isValidGithubSegment("technolabs-org"), true);
  assert.equal(isValidGithubSegment("app.v2_prod"), true);
  assert.equal(isValidGithubSegment(".."), false);
  assert.equal(isValidGithubSegment("."), false);
  assert.equal(isValidGithubSegment("owner/evil"), false);
  assert.equal(isValidGithubSegment(""), false);
});

test("githubCallbackHandler rejects mismatched or missing OAuth state cookie", async () => {
  const prevId = process.env.GITHUB_CLIENT_ID;
  const prevSecret = process.env.GITHUB_CLIENT_SECRET;
  process.env.GITHUB_CLIENT_ID = "test-client";
  process.env.GITHUB_CLIENT_SECRET = "test-secret";

  try {
    const req = {
      query: { code: "oauth-code-123", state: "forged-state" },
      headers: { cookie: "gh_oauth_state=expected-state-456" },
      protocol: "https",
      get: () => "technolabs.online",
    } as unknown as Request;
    const { res, state } = createMockResponse();

    await githubCallbackHandler(req, res);

    assert.equal(state.statusCode, 400);
    assert.ok(state.clearedCookies.includes("gh_oauth_state"));
    assert.match(String(state.body), /Invalid or expired authorization state/);
  } finally {
    if (prevId === undefined) delete process.env.GITHUB_CLIENT_ID;
    else process.env.GITHUB_CLIENT_ID = prevId;
    if (prevSecret === undefined) delete process.env.GITHUB_CLIENT_SECRET;
    else process.env.GITHUB_CLIENT_SECRET = prevSecret;
  }
});

test("getGithubRepoDetailsHandler rejects path traversal in owner or repo params", async () => {
  const req = {
    headers: { cookie: "gh_token=fake-token" },
    params: { owner: "..", repo: "users" },
  } as unknown as Request;
  const { res, state } = createMockResponse();

  await getGithubRepoDetailsHandler(req, res);

  assert.equal(state.statusCode, 400);
  assert.deepEqual(state.body, { error: "Invalid GitHub repository owner or name" });
});
