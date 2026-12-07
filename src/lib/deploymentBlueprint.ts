export interface DeploymentSecretSpec {
  name: string;
  scope: "GitHub Actions" | "Cloudflare Pages" | "Both";
  required: boolean;
  purpose: string;
}

export interface PagesBuildSettings {
  projectName: string;
  frameworkPreset: string;
  productionBranch: string;
  buildCommand: string;
  buildOutputDirectory: string;
  rootDirectory: string;
  nodeVersion: string;
  functionsDirectory: string;
  routesFile: string;
}

export interface DomainMappingStep {
  step: number;
  title: string;
  detail: string;
  commandOrValue?: string;
}

export interface DeploymentBlueprint {
  repoSlug: string;
  branch: string;
  domain: string;
  pagesProject: string;
  pagesSubdomain: string;
  pagesBuildSettings: PagesBuildSettings;
  domainMappingSteps: DomainMappingStep[];
  gitCommands: string;
  ghSecretsCommands: string;
  localDeployCommands: string;
  secrets: DeploymentSecretSpec[];
}

const VALID_REPO_SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const VALID_PROJECT_SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/i;
const VALID_BRANCH = /^[A-Za-z0-9._/-]{1,80}$/;

export function sanitizeRepoSlug(raw?: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  return VALID_REPO_SLUG.test(cleaned) ? cleaned : "your-org/technolabs-online";
}

export function sanitizePagesProjectSlug(raw?: string): string {
  const cleaned = String(raw || "").trim().toLowerCase();
  return VALID_PROJECT_SLUG.test(cleaned) ? cleaned : "technolabs-online";
}

export function sanitizeBranchName(raw?: string): string {
  const cleaned = String(raw || "").trim();
  return VALID_BRANCH.test(cleaned) && !cleaned.includes("..") ? cleaned : "main";
}

export function isTrustedOAuthOrigin(eventOrigin: string, currentOrigin: string): boolean {
  const origin = String(eventOrigin || "").trim();
  if (!origin) return false;
  if (currentOrigin && origin === currentOrigin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "technolabs.online" ||
      host === "www.technolabs.online" ||
      host.endsWith(".technolabs.online") ||
      host.endsWith(".pages.dev") ||
      host.endsWith(".run.app")
    );
  } catch {
    return false;
  }
}

export function buildDeploymentBlueprint(options?: {
  repoSlug?: string;
  branch?: string;
  domain?: string;
  pagesProject?: string;
}): DeploymentBlueprint {
  const repoSlug = sanitizeRepoSlug(options?.repoSlug);
  const branch = sanitizeBranchName(options?.branch || "main");
  const pagesProject = sanitizePagesProjectSlug(options?.pagesProject || "technolabs-online");
  const domain = String(options?.domain || "technolabs.online")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "") || "technolabs.online";
  const pagesSubdomain = `${pagesProject}.pages.dev`;

  const pagesBuildSettings: PagesBuildSettings = {
    projectName: pagesProject,
    frameworkPreset: "Vite",
    productionBranch: branch,
    buildCommand: "npm run build",
    buildOutputDirectory: "dist",
    rootDirectory: "/",
    nodeVersion: "22",
    functionsDirectory: "functions",
    routesFile: "public/_routes.json",
  };

  const domainMappingSteps: DomainMappingStep[] = [
    {
      step: 1,
      title: "Connect GitHub & Set Build Settings",
      detail: `Push to '${branch}' (GitHub Actions deploys automatically) or connect '${repoSlug}' in Cloudflare Pages with Build command 'npm run build', Output directory 'dist', and Node 22 (.node-version).`,
      commandOrValue: "Build: npm run build  |  Output: dist  |  Node: 22",
    },
    {
      step: 2,
      title: `Attach Custom Domains (${domain} & www.${domain})`,
      detail: `In Cloudflare Dashboard -> Workers & Pages -> ${pagesProject} -> Custom domains, add both '${domain}' and 'www.${domain}' (or run 'npm run cf:dns' for automated binding).`,
      commandOrValue: `${domain}, www.${domain} -> ${pagesSubdomain}`,
    },
    {
      step: 3,
      title: "Configure Email-Safe Proxied CNAME Records",
      detail: `Point '@' and 'www' CNAME records to '${pagesSubdomain}' with Cloudflare Proxy ON (orange cloud). Remove any dummy AAAA (100::) record while preserving all MX, TXT/SPF, DKIM, and DMARC email records.`,
      commandOrValue: `CNAME @ -> ${pagesSubdomain} (Proxied)  |  CNAME www -> ${pagesSubdomain} (Proxied)`,
    },
    {
      step: 4,
      title: "Enforce Full (Strict) SSL/TLS & Always Use HTTPS",
      detail: `Under SSL/TLS -> Overview choose 'Full (strict)', enable 'Always Use HTTPS' and 'Minimum TLS 1.2' under Edge Certificates, then add GEMINI_API_KEY in Pages Settings -> Variables and Secrets.`,
      commandOrValue: `curl -fsSL https://${domain}/api/health`,
    },
  ];

  const gitCommands = [
    "git init",
    `git branch -M ${branch}`,
    `git remote add origin https://github.com/${repoSlug}.git`,
    "git add .",
    'git commit -m "Connect TechnoLab to GitHub & Cloudflare Pages (technolabs.online)"',
    `git push -u origin ${branch}`,
  ].join("\n");

  const ghSecretsCommands = [
    `gh secret set CLOUDFLARE_API_TOKEN --repo ${repoSlug}`,
    `gh secret set CLOUDFLARE_ACCOUNT_ID --repo ${repoSlug}`,
    `gh secret set CLOUDFLARE_ZONE_ID --repo ${repoSlug}`,
  ].join("\n");

  const localDeployCommands = [
    "npm run cf:verify && npm run lint && npm test && npm run build",
    `npx wrangler pages deploy dist --project-name=${pagesProject} --branch=${branch}`,
    "npm run cf:dns",
  ].join("\n");

  const secrets: DeploymentSecretSpec[] = [
    {
      name: "CLOUDFLARE_API_TOKEN",
      scope: "GitHub Actions",
      required: true,
      purpose: "Pages:Edit + D1:Edit + Zone DNS:Edit + Zone Settings:Edit (no IP filter)",
    },
    {
      name: "CLOUDFLARE_ACCOUNT_ID",
      scope: "GitHub Actions",
      required: true,
      purpose: "Target Cloudflare account hosting Pages, D1 (technolabs_db), and KV",
    },
    {
      name: "CLOUDFLARE_ZONE_ID",
      scope: "GitHub Actions",
      required: true,
      purpose: `Zone ID for ${domain} (auto-binds apex/www CNAME & Full Strict SSL)`,
    },
    {
      name: "GEMINI_API_KEY",
      scope: "Cloudflare Pages",
      required: true,
      purpose: "Server-side Gemini Vision & Clinical AI inside Pages Functions (/api/worker, /api/chat)",
    },
    {
      name: "ADMIN_RECOVERY_KEY",
      scope: "Cloudflare Pages",
      required: false,
      purpose: "Optional server-side recovery key for Admin account (32726)",
    },
  ];

  return {
    repoSlug,
    branch,
    domain,
    pagesProject,
    pagesSubdomain,
    pagesBuildSettings,
    domainMappingSteps,
    gitCommands,
    ghSecretsCommands,
    localDeployCommands,
    secrets,
  };
}
