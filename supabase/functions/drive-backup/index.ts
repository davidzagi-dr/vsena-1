import { exchangeRefresh, GoogleAccessRevoked, refreshCoordinator } from "../_shared/google-refresh.ts";
import { googleEnvironment } from "../_shared/google-environment.ts";
import { trial } from "./restore-trial.ts";
import { backup, BackupError } from "./backup.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const env = (k: string) => Deno.env.get(k) || "";
const config = googleEnvironment(env);
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const redirect = (config?.supabaseOrigin || "") + "/functions/v1/drive-backup";
const headers = {
  ...(config ? { "Access-Control-Allow-Origin": config.appOrigin } : {}),
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
const hash = async (s: string) =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
  );
const hex = (a: Uint8Array) =>
  Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("");
async function encrypt(s: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    await hash("zagorc-drive-v1:" + env("DRIVE_CLIENT_SECRET")),
    "AES-GCM",
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(s),
    ),
  );
  return btoa(String.fromCharCode(...iv, ...bytes));
}
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

const coordinateRefresh = refreshCoordinator();
async function refreshAccess(expected?: string) {
  const { data, error } = await db.from("zagorc_drive_connection")
    .select("encrypted_token").eq("id", "zagorc").single();
  if (error || !data?.encrypted_token) {
    throw new BackupError("Najprej poveži Google Drive.");
  }
  const credential = data.encrypted_token as string;
  if (expected !== undefined && expected !== credential) {
    throw new BackupError("Povezava z Google Drive se je spremenila. Ponovi kopiranje.");
  }
  const access = await coordinateRefresh("zagorc", credential, () => renewDrive(credential));
  return { access, credential };
}

async function renewDrive(credential: string) {
  const encrypted = Uint8Array.from(
    atob(credential),
    (c) => c.charCodeAt(0),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    await hash("zagorc-drive-v1:" + env("DRIVE_CLIENT_SECRET")),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: encrypted.slice(0, 12) },
    key,
    encrypted.slice(12),
  );
  const token = await exchangeRefresh(new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: new TextDecoder().decode(clear),
    client_id: env("DRIVE_CLIENT_ID"),
    client_secret: env("DRIVE_CLIENT_SECRET"),
  })).catch(error => {
    if (error instanceof GoogleAccessRevoked) throw error;
    throw new BackupError("Google ni obnovil dostopa do varnostnih kopij.");
  });
  if (config?.isolated && !await verifiedDriveAccount(token.access_token)) {
    throw new BackupError("Testni račun Google Drive se ne ujema z nastavitvijo.");
  }
  return token.access_token as string;
}

async function verifiedDriveAccount(accessToken: string) {
  if (!config?.driveEmail) return false;
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: "Bearer " + accessToken },
    signal: AbortSignal.timeout(10_000),
  });
  const user = await response.json();
  return response.ok && user.email === config.driveEmail && user.email_verified === true;
}

async function runBackup(runId: string) {
  let backupError = null;
  try {
    const { access, credential } = await refreshAccess();
    await backup(db, access, runId, async () => (await refreshAccess(credential)).access);
  } catch (error) {
    console.error(
      "Drive backup failed:",
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown",
    );
    backupError = error instanceof GoogleAccessRevoked ? "Googlovo dovoljenje je poteklo. Znova poveži Google Drive." : error instanceof BackupError
      ? error.message
      : "Varnostno kopiranje se ni dokončalo. Poskusi znova.";
  } finally {
    const { error } = await db.from("zagorc_drive_connection")
      .update({ run_id: null, run_until: null, backup_error: backupError })
      .eq("id", "zagorc").eq("run_id", runId);
    if (error) console.error("Drive backup could not release its lease");
  }
}

async function startBackup(secret: string | null) {
  const runId = crypto.randomUUID();
  const result = await db.rpc("zagorc_drive_claim", {
    p_run: runId,
    p_scheduled_secret: secret,
  });
  if (result.error?.code === "42501") {
    return json({ error: "Dostop zavrnjen." }, 403);
  }
  if (result.error) throw Error("claim");
  if (result.data) EdgeRuntime.waitUntil(runBackup(runId));
  return json({ running: !!result.data }, 202);
}

Deno.serve(async (req) => {
  try {
    if (!config?.driveAdmin || !config.driveEmail) {
      return json({ error: "Ločeno okolje Google Drive ni pravilno nastavljeno." }, 503);
    }
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (!env("DRIVE_CLIENT_ID") || !env("DRIVE_CLIENT_SECRET")) {
      return json({ error: "Manjkajo Google nastavitve." }, 503);
    }
    if (req.method === "GET") {
      const p = new URL(req.url).searchParams;
      const state = p.get("state"), code = p.get("code");
      if (!state || !code) return json({ error: "Odobritev ni uspela." }, 400);
      const { data, error } = await db.from("zagorc_drive_state").delete().eq(
        "state",
        hex(await hash(state)),
      ).gt("expires_at", new Date().toISOString()).select("state")
        .maybeSingle();
      if (error || !data) {
        return json({ error: "Neveljavna ali potekla odobritev." }, 403);
      }
      const t = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
          code,
          client_id: env("DRIVE_CLIENT_ID"),
          client_secret: env("DRIVE_CLIENT_SECRET"),
          redirect_uri: redirect,
          grant_type: "authorization_code",
        }),
      });
      const token = await t.json();
      if (!t.ok || !token.access_token) {
        return json({ error: "Google Drive dovoljenja ni bilo mogoče potrditi." }, 400);
      }
      if (!await verifiedDriveAccount(token.access_token)) {
        return json({ error: config.isolated ? "Izberi dovoljen testni Google račun." : "Izberi poslovni Google račun." }, 403);
      }
      let encryptedRefreshToken: string;
      if (typeof token.refresh_token === "string" && token.refresh_token) {
        encryptedRefreshToken = await encrypt(token.refresh_token);
      } else {
        const previous = await db.from("zagorc_drive_connection")
          .select("encrypted_token").eq("id", "zagorc").maybeSingle();
        if (previous.error || !previous.data?.encrypted_token) {
          return json({
            error: "Google ni vrnil novega trajnega dovoljenja. Obstoječa povezava ostaja shranjena; poskusi ponovno povezati Drive."
          }, 409);
        }
        encryptedRefreshToken = previous.data.encrypted_token;
      }
      const saved = await db.from("zagorc_drive_connection").upsert({
        id: "zagorc",
        encrypted_token: encryptedRefreshToken,
        connected_at: new Date().toISOString(),
      });
      if (saved.error) throw Error("save");
      return new Response(
        "Google Drive je povezan. Vrni se v aplikacijo kamenZAGI. V Nastavitvah lahko zaženeš varnostno kopiranje.",
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        },
      );
    }
    if (req.method !== "POST") return json({ error: "Method" }, 405);
    const { action, start = 0, stamp } = await req.json();
    if (action === "scheduled") {
      if (config.isolated) return json({ error: "Urnik v ločenem okolju ni omogočen." }, 403);
      const secret = req.headers.get("X-Zagorc-Scheduler");
      if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
        return json({ error: "Dostop zavrnjen." }, 403);
      }
      return await startBackup(secret);
    }
    const jwt = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ||
      "";
    const { data: { user }, error } = await db.auth.getUser(jwt);
    if (error || user?.id !== config.driveAdmin) {
      return json({ error: "Dostop zavrnjen." }, 403);
    }
    const membership = await db.from("app_users").select("user_id").eq(
      "user_id",
      user.id,
    ).maybeSingle();
    if (membership.error || !membership.data) {
      return json({ error: "Dostop zavrnjen." }, 403);
    }
    if (action === "restore-trial") {
      const readPlan = async () => {
        const { data, error } = await db.rpc("zagorc_drive_restore_trial");
        if (error || !data) throw new BackupError("Počakaj na zaključek nove varnostne kopije in ponovi preizkus.");
        return data;
      };
      try {
        const source = await readPlan();
        const { access } = await refreshAccess();
        const report = await trial(source, access, start, stamp);
        if ((await readPlan()).stamp !== source.stamp) {
          throw new BackupError("Kopija se je med preverjanjem spremenila. Ponovi preizkus.");
        }
        return json(report);
      } catch (error) {
        return json({error: error instanceof BackupError ? error.message :
          "Poskusne obnovitve ni bilo mogoče dokončati. Preveri povezavo z Drivom."}, 409);
      }
    }
    if (action === "backup") {
      const r = await db.from("zagorc_drive_connection").select("id").eq(
        "id",
        "zagorc",
      ).maybeSingle();
      if (r.error) throw Error("connection");
      if (!r.data) return json({ error: "Najprej poveži Google Drive." }, 409);
      return await startBackup(null);
    }
    if (action === "status") {
      const r = await db.from("zagorc_drive_connection")
        .select("connected_at,last_success_at,run_until,backup_error").eq(
          "id",
          "zagorc",
        ).maybeSingle();
      if (r.error) throw Error("status");
      const until = r.data?.run_until;
      const running = !!until && Date.parse(until) > Date.now();
      let needsReconnect = false;
      let statusError = null;
      if (r.data) {
        try {
          await refreshAccess();
        } catch (error) {
          needsReconnect = error instanceof GoogleAccessRevoked;
          statusError = needsReconnect
            ? "Google je preklical Google Drive dovoljenje. Znova poveži Google Drive."
            : "Povezave Google Drive trenutno ni mogoče preveriti.";
        }
      }
      return json({
        connected: !!r.data && !needsReconnect,
        needsReconnect,
        lastSuccessAt: r.data?.last_success_at,
        running,
        backupFailed: !!r.data?.backup_error || (!!until && !running),
        backupError: statusError || r.data?.backup_error ||
          (until && !running ? "Prejšnje kopiranje se ni dokončalo." : null),
      });
    }
    if (action !== "connect") return json({ error: "Neznano dejanje." }, 400);
    const state = hex(crypto.getRandomValues(new Uint8Array(32)));
    await db.from("zagorc_drive_state").delete().lt(
      "expires_at",
      new Date().toISOString(),
    );
    const r = await db.from("zagorc_drive_state").insert({
      state: hex(await hash(state)),
      expires_at: new Date(Date.now() + 600000).toISOString(),
    });
    if (r.error) throw Error("state");
    const url = "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id: env("DRIVE_CLIENT_ID"),
        redirect_uri: redirect,
        response_type: "code",
        scope: "openid email https://www.googleapis.com/auth/drive.file",
        access_type: "offline",
        prompt: "consent select_account",
        state,
      });
    return json({ url });
  } catch {
    return json({ error: "Napaka povezave. Poskusi ponovno." }, 500);
  }
});
