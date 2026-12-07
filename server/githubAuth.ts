import crypto from "node:crypto";
import type { Request, Response } from "express";

export function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isValidGithubSegment(value: unknown): boolean {
  if (typeof value !== "string") return false;
  if (!value || value === "." || value === ".." || value.length > 100) return false;
  return /^[A-Za-z0-9_.-]+$/.test(value);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getAppBaseUrl(req?: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/$/, "");
  }
  if (req) {
    const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "http";
    const host = req.get("host") || "localhost:3000";
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}

export function getGithubAuthUrlHandler(req: Request, res: Response) {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim() || "";
  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/callback`;

  if (!clientId) {
    return res.status(503).json({
      configured: false,
      error: "GITHUB_CLIENT_ID is not configured in environment variables.",
      callbackUrl: redirectUri,
    });
  }

  const state = crypto.randomBytes(16).toString("hex");
  res.cookie("gh_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "repo workflow read:user",
    state,
  });

  return res.json({
    configured: true,
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    callbackUrl: redirectUri,
  });
}

export async function githubCallbackHandler(req: Request, res: Response) {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const returnedState = typeof req.query.state === "string" ? req.query.state : "";
  const cookies = parseCookies(req.headers.cookie);
  const expectedState = cookies.gh_oauth_state || "";
  const clientId = process.env.GITHUB_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || "";
  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/callback`;

  res.clearCookie("gh_oauth_state", {
    httpOnly: true,
    secure: true,
    sameSite: "none",
  });

  if (!code || !clientId || !clientSecret) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;">
        <h3>GitHub OAuth Incomplete</h3>
        <p>Missing authorization code or GitHub OAuth credentials.</p>
      </body></html>
    `);
  }

  const stateBufA = Buffer.from(returnedState, "utf8");
  const stateBufB = Buffer.from(expectedState, "utf8");
  if (
    !returnedState ||
    !expectedState ||
    stateBufA.length !== stateBufB.length ||
    !crypto.timingSafeEqual(stateBufA, stateBufB)
  ) {
    return res.status(400).send(`
      <html><body style="font-family:sans-serif;padding:24px;">
        <h3>GitHub OAuth Verification Failed</h3>
        <p>Invalid or expired authorization state. Please restart the connection flow.</p>
      </body></html>
    `);
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error_description?: string;
      error?: string;
    };

    if (!tokenJson.access_token) {
      const safeErr = escapeHtml(tokenJson.error_description || tokenJson.error || "Token exchange failed");
      return res.status(400).send(`
        <html><body style="font-family:sans-serif;padding:24px;">
          <h3>GitHub OAuth Error</h3>
          <p>${safeErr}</p>
        </body></html>
      `);
    }

    res.cookie("gh_token", tokenJson.access_token, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.send(`
      <html>
        <body style="font-family:sans-serif;padding:24px;text-align:center;">
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'github' }, window.location.origin);
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>GitHub connected successfully. Closing window...</p>
        </body>
      </html>
    `);
  } catch (err) {
    const safeMsg = escapeHtml(err instanceof Error ? err.message : "Unknown error");
    return res.status(500).send(`
      <html><body style="font-family:sans-serif;padding:24px;">
        <h3>GitHub Callback Error</h3>
        <p>${safeMsg}</p>
      </body></html>
    `);
  }
}

export async function getGithubStatusHandler(req: Request, res: Response) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.gh_token;
  const baseUrl = getAppBaseUrl(req);
  const callbackUrl = `${baseUrl}/auth/callback`;
  const oauthConfigured = Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()
  );

  if (!token) {
    return res.json({
      connected: false,
      oauthConfigured,
      callbackUrl,
      user: null,
      repos: [],
    });
  }

  try {
    const [userRes, reposRes] = await Promise.all([
      fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "technolabs-devops",
        },
      }),
      fetch("https://api.github.com/user/repos?sort=updated&per_page=20", {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "technolabs-devops",
        },
      }),
    ]);

    if (!userRes.ok) {
      return res.json({
        connected: false,
        oauthConfigured,
        callbackUrl,
        user: null,
        repos: [],
      });
    }

    const user = (await userRes.json()) as {
      login: string;
      name: string | null;
      avatar_url: string;
      html_url: string;
    };
    const reposRaw = reposRes.ok
      ? ((await reposRes.json()) as Array<{
          full_name: string;
          default_branch: string;
          private: boolean;
          html_url: string;
          updated_at: string;
        }>)
      : [];

    return res.json({
      connected: true,
      oauthConfigured,
      callbackUrl,
      user: {
        login: user.login,
        name: user.name,
        avatarUrl: user.avatar_url,
        profileUrl: user.html_url,
      },
      repos: reposRaw.map((r) => ({
        fullName: r.full_name,
        defaultBranch: r.default_branch,
        private: r.private,
        url: r.html_url,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    return res.status(500).json({
      connected: false,
      oauthConfigured,
      callbackUrl,
      error: err instanceof Error ? err.message : "GitHub API error",
    });
  }
}

export async function getGithubRepoDetailsHandler(req: Request, res: Response) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.gh_token;
  if (!token) {
    return res.status(401).json({ error: "Not authenticated with GitHub" });
  }

  const { owner, repo } = req.params;
  if (!isValidGithubSegment(owner) || !isValidGithubSegment(repo)) {
    return res.status(400).json({ error: "Invalid GitHub repository owner or name" });
  }

  const safeOwner = encodeURIComponent(owner);
  const safeRepo = encodeURIComponent(repo);
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "technolabs-devops",
  };

  try {
    const [workflowsRes, runsRes, cnameRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${safeOwner}/${safeRepo}/contents/.github/workflows`, { headers }),
      fetch(`https://api.github.com/repos/${safeOwner}/${safeRepo}/actions/runs?per_page=5`, { headers }),
      fetch(`https://api.github.com/repos/${safeOwner}/${safeRepo}/contents/CNAME`, { headers }),
    ]);

    const workflows = workflowsRes.ok
      ? ((await workflowsRes.json()) as Array<{ name: string; path: string }>)
      : [];
    const runsJson = runsRes.ok
      ? ((await runsRes.json()) as {
          workflow_runs?: Array<{
            id: number;
            name: string;
            status: string;
            conclusion: string | null;
            html_url: string;
            created_at: string;
          }>;
        })
      : { workflow_runs: [] };

    let cnameText: string | null = null;
    if (cnameRes.ok) {
      const cnameJson = (await cnameRes.json()) as { content?: string };
      if (cnameJson.content) {
        cnameText = Buffer.from(cnameJson.content, "base64").toString("utf8").trim();
      }
    }

    return res.json({
      repo: `${owner}/${repo}`,
      workflows: Array.isArray(workflows) ? workflows.map((w) => w.name) : [],
      runs: (runsJson.workflow_runs || []).map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        conclusion: r.conclusion,
        url: r.html_url,
        createdAt: r.created_at,
      })),
      cname: cnameText,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to inspect GitHub repo",
    });
  }
}

export function logoutGithubHandler(_req: Request, res: Response) {
  res.clearCookie("gh_token", {
    httpOnly: true,
    secure: true,
    sameSite: "none",
  });
  return res.json({ ok: true });
}
