const productionSupabase = "https://hxvwahlwcyztwzomfupy.supabase.co";
const productionApp = "https://davidzagi-dr.github.io/vsena-1/";
const productionDriveAdmin = "b1b7d463-f619-4358-8a31-9c87d1ad38cd";
const productionDriveEmail = "kamnosestvo.zagorc1@gmail.com";

type ReadEnv = (name: string) => string | undefined;
type Environment = {
  isolated: boolean;
  supabaseOrigin: string;
  appUrl: string;
  appOrigin: string;
  driveAdmin: string | null;
  driveEmail: string | null;
  gmailAccounts: ReadonlySet<string>;
};

const email = (value: string | undefined) => {
  const clean = value?.trim().toLowerCase() || "";
  return /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(clean) ? clean : null;
};
function gmailIdentity(address: string | null) {
  if (!address) return null;
  const [user, domain] = address.split("@");
  return domain === "gmail.com" || domain === "googlemail.com"
    ? user.split("+")[0].replaceAll(".", "") + "@gmail.com"
    : address;
}
const businessGmailIdentity = gmailIdentity(productionDriveEmail);
function httpsUrl(value: string | undefined) {
  try {
    const url = new URL(value || "");
    if (url.protocol === "https:" && !url.search && !url.hash &&
      !url.username && !url.password) return url;
  } catch { /* Configuration is invalid, not a transient request error. */ }
  return null;
}

export function googleEnvironment(env: ReadEnv): Environment | null {
  const backend = httpsUrl(env("SUPABASE_URL"));
  if (!backend || backend.pathname !== "/" || backend.port ||
    !/^[a-z0-9]{20}\.supabase\.co$/.test(backend.hostname)) return null;
  const requestedIsolation = env("KAMENZAGI_GOOGLE_ISOLATED");
  if (backend.origin === productionSupabase) {
    // Refuse rather than reuse the production account when isolation is requested.
    if (requestedIsolation && requestedIsolation !== "0") return null;
    return {
      isolated: false, supabaseOrigin: backend.origin, appUrl: productionApp,
      appOrigin: new URL(productionApp).origin, driveAdmin: productionDriveAdmin,
      driveEmail: productionDriveEmail, gmailAccounts: new Set<string>(),
    };
  }
  if (requestedIsolation !== "1" ||
    env("KAMENZAGI_STAGING_SUPABASE_ORIGIN") !== backend.origin) return null;
  const app = httpsUrl(env("KAMENZAGI_STAGING_APP_URL"));
  if (!app || app.origin === new URL(productionApp).origin ||
    app.origin === productionSupabase) return null;

  const id = env("KAMENZAGI_STAGING_DRIVE_ADMIN_ID") || "";
  const address = email(env("KAMENZAGI_STAGING_DRIVE_EMAIL"));
  if ((id || address) && (!address || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
    id.toLowerCase() === productionDriveAdmin || gmailIdentity(address) === businessGmailIdentity)) return null;
  const gmailAccounts = new Set<string>();
  for (const raw of (env("KAMENZAGI_STAGING_GMAIL_ACCOUNTS") || "").split(",").filter(value => value.trim())) {
    const value = email(raw);
    if (!value || gmailIdentity(value) === businessGmailIdentity) return null;
    gmailAccounts.add(value);
  }
  return {
    isolated: true, supabaseOrigin: backend.origin, appUrl: app.href,
    appOrigin: app.origin, driveAdmin: id.toLowerCase() || null,
    driveEmail: address, gmailAccounts,
  };
}

export function canOpenGmail(config: Environment, address: unknown): boolean {
  if (typeof address !== "string" || !address.length) return false;
  return !config.isolated || config.gmailAccounts.has(address.trim().toLowerCase());
}
export function gmailScope(config: Environment): string {
  return config.isolated
    ? "https://www.googleapis.com/auth/gmail.readonly"
    : "https://www.googleapis.com/auth/gmail.modify";
}
export function canMutateGmail(config: Environment, action: unknown): boolean {
  return !config.isolated || (action !== "send" && action !== "modify");
}
export function gmailFinishUrl(config: Environment, status: string): string {
  const url = new URL(config.appUrl);
  url.searchParams.set("gmail", status);
  return url.href;
}
