import { exchangeRefresh, GoogleAccessRevoked, GoogleRefreshUnavailable, refreshCoordinator } from "../_shared/google-refresh.ts";
import { canMutateGmail, canOpenGmail, gmailFinishUrl, gmailScope, googleEnvironment } from "../_shared/google-environment.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const config = googleEnvironment(name => Deno.env.get(name));
const headers = {
  ...(config ? { "Access-Control-Allow-Origin": config.appOrigin } : {}),
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers });

const coordinateRefresh = refreshCoordinator();
const accessTokenCache = new Map<string, { token: string; expiresAt: number; credential: string }>();
class GmailReauthorizationRequired extends Error {}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const random = () =>
  base64url(crypto.getRandomValues(new Uint8Array(32)));

async function hash(value: string) {
  return base64url(new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(value)
    )
  ));
}

Deno.serve(async (req) => {
  if (!config) return reply({ error: "Ločeno okolje Google ni pravilno nastavljeno." }, 503);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  if (req.method === "GET") {
    const finish = (status: string) => Response.redirect(gmailFinishUrl(config, status), 303);

    try {
      const params = new URL(req.url).searchParams;
      const code = params.get("code");
      const state = params.get("state");

      if (params.has("error") || !code || !state) {
        return finish("cancelled");
      }

      const url = config.supabaseOrigin;
      const admin = createClient(
        url,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } }
      );

      const { data: saved, error: stateError } =
        await admin.from("gmail_oauth_states")
          .delete()
          .eq("state_hash", await hash(state))
          .gt("expires_at", new Date().toISOString())
          .select("user_id, code_verifier")
          .maybeSingle();

      if (stateError || !saved) {
        return finish("invalid_state");
      }

      const { data: member, error: memberError } =
        await admin.from("app_users")
          .select("user_id")
          .eq("user_id", saved.user_id)
          .maybeSingle();

      if (memberError || !member) {
        return finish("denied");
      }

      const tokenResponse = await fetch(
        "https://oauth2.googleapis.com/token",
        {
          method: "POST",
          body: new URLSearchParams({
            code,
            client_id: Deno.env.get("GOOGLE_CLIENT_ID")!,
            client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!,
            redirect_uri: url + "/functions/v1/gmail-api",
            grant_type: "authorization_code",
            code_verifier: saved.code_verifier
          })
        }
      );

      const tokens = await tokenResponse.json();

      if (!tokenResponse.ok || !tokens.access_token) {
        return finish("token_error");
      }

      const profileResponse = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/profile",
        {
          headers: {
            Authorization: "Bearer " + tokens.access_token
          }
        }
      );

      const profile = await profileResponse.json();

      if (!profileResponse.ok || !canOpenGmail(config, profile.emailAddress)) {
        return finish("profile_error");
      }

      let encryptedToken: string;
      if (typeof tokens.refresh_token === "string" && tokens.refresh_token) {
        const key = await crypto.subtle.importKey(
          "raw",
          Uint8Array.from(
            atob(Deno.env.get("GMAIL_ENCRYPTION_KEY")!),
            c => c.charCodeAt(0)
          ),
          "AES-GCM",
          false,
          ["encrypt"]
        );
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encrypted = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          key,
          new TextEncoder().encode(tokens.refresh_token)
        );
        encryptedToken = base64url(iv) + "." +
          base64url(new Uint8Array(encrypted));
      } else {
        const { data: previous, error: previousError } =
          await admin.from("gmail_connections")
            .select("gmail_email, encrypted_refresh_token")
            .eq("user_id", saved.user_id)
            .maybeSingle();
        if (
          previousError || !previous?.encrypted_refresh_token ||
          previous.gmail_email.toLowerCase() !==
            String(profile.emailAddress).toLowerCase()
        ) return finish("token_error");
        encryptedToken = previous.encrypted_refresh_token;
      }

      const { error: saveError } =
        await admin.from("gmail_connections").upsert({
          user_id: saved.user_id,
          gmail_email: profile.emailAddress,
          encrypted_refresh_token: encryptedToken,
          updated_at: new Date().toISOString()
        }, { onConflict: "user_id" });

      if (saveError) {
        return finish("save_error");
      }

      return finish("connected");

    } catch {
      return finish("server_error");
    }
  }


  if (req.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  try {
    const auth = req.headers.get("Authorization");

    if (!auth?.startsWith("Bearer ")) {
      return reply({ error: "Prijava je obvezna" }, 401);
    }

    const url = config.supabaseOrigin;

    const supabase = createClient(
      url,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth } } }
    );

    const { data: { user }, error } =
      await supabase.auth.getUser(auth.slice(7));

    if (error || !user) {
      return reply({ error: "Neveljavna prijava" }, 401);
    }

    const { data: member, error: memberError } =
      await supabase.from("app_users")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

    if (memberError || !member) {
      return reply({ error: "Dostop zavrnjen" }, 403);
    }

    const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
    const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
    const encryptionKey = Deno.env.get("GMAIL_ENCRYPTION_KEY");

    let encryptionReady = false;

    try {
      encryptionReady = atob(encryptionKey || "").length === 32;
    } catch {
      encryptionReady = false;
    }

    const body = await req.json().catch(() => ({}));
    if (!canMutateGmail(config, body.action)) {
      return reply({ error: "Preizkus Gmaila je samo za branje. Pošiljanje in spremembe niso dovoljeni." }, 403);
    }

    if (body.action === "connect") {
      if (!clientId || !clientSecret || !encryptionReady) {
        return reply({ error: "Gmail nastavitve niso pripravljene" }, 503);
      }

      const admin = createClient(
        url,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } }
      );

      const state = random();
      const verifier = random();

      const { error: stateError } =
        await admin.from("gmail_oauth_states").insert({
          state_hash: await hash(state),
          user_id: user.id,
          code_verifier: verifier,
          expires_at: new Date(Date.now() + 600000).toISOString()
        });

      if (stateError) {
        return reply({ error: "Povezave ni bilo mogoče pripraviti" }, 500);
      }

      const google = new URL(
        "https://accounts.google.com/o/oauth2/v2/auth"
      );

      google.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: url + "/functions/v1/gmail-api",
        response_type: "code",
        scope: gmailScope(config),
        access_type: "offline",
        prompt: "consent select_account",
        state,
        code_challenge: await hash(verifier),
        code_challenge_method: "S256"
      }).toString();

      return reply({
        ok: true,
        authorizationUrl: google.toString()
      });
    }
    if (body.action === "status" ||
        body.action === "list" ||
        body.action === "read" || body.action === "send" || body.action === "modify" || body.action === "attachment" || body.action === "unreadCount" || body.action === "signature") {

      const admin = createClient(
        url,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } }
      );

      const { data: connection, error: connectionError } =
        await admin.from("gmail_connections")
          .select("gmail_email, encrypted_refresh_token")
          .eq("user_id", user.id)
          .maybeSingle();

      if (connectionError) {
        return reply({ error: "Napaka povezave" }, 500);
      }

      if (!connection) {
        if (body.action === "status") {
          return reply({ ok: true, connected: false, email: null });
        }
        return reply({ error: "Gmail ni povezan" }, 409);
      }

      if (!canOpenGmail(config, connection.gmail_email)) {
        return reply({ error: "Ta Gmail račun ni dovoljen v testnem okolju." }, 403);
      }
      const decode = (value: string) =>
        Uint8Array.from(
          atob(value.replace(/-/g, "+")
            .replace(/_/g, "/")
            .padEnd(Math.ceil(value.length / 4) * 4, "=")),
          c => c.charCodeAt(0)
        );

      const getAccessToken = async (rejected?: string): Promise<string> => {
        const cached = accessTokenCache.get(user.id);
        if (cached && cached.token !== rejected && cached.credential === connection.encrypted_refresh_token && cached.expiresAt > Date.now() + 60_000) {
          return cached.token;
        }
        if (cached?.token === rejected && cached?.credential === connection.encrypted_refresh_token) {
          accessTokenCache.delete(user.id);
        }
        return coordinateRefresh(user.id, connection.encrypted_refresh_token, renew);
      };
      const renew = async (): Promise<string> => {
        const [iv, encrypted] =
          connection.encrypted_refresh_token.split(".");
        const key = await crypto.subtle.importKey(
          "raw",
          Uint8Array.from(atob(encryptionKey!), c => c.charCodeAt(0)),
          "AES-GCM",
          false,
          ["decrypt"]
        );
        const decrypted = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: decode(iv) },
          key,
          decode(encrypted)
        );
        const refreshToken = new TextDecoder().decode(decrypted);
        const tokens = await exchangeRefresh(new URLSearchParams({
          client_id: clientId!, client_secret: clientSecret!,
          refresh_token: refreshToken, grant_type: "refresh_token",
        }));
        if (config.isolated) {
          const profileResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
            headers: { Authorization: "Bearer " + tokens.access_token },
            signal: AbortSignal.timeout(10_000),
          }).catch(() => { throw new GoogleRefreshUnavailable(); });
          if (!profileResponse.ok) throw new GoogleRefreshUnavailable();
          const profile = await profileResponse.json().catch(() => null);
          if (!profile?.emailAddress) throw new GoogleRefreshUnavailable();
          if (!canOpenGmail(config, profile.emailAddress) ||
            String(profile.emailAddress).toLowerCase() !== connection.gmail_email.toLowerCase()) {
            throw new GmailReauthorizationRequired();
          }
        }
        const expiresIn = Math.min(3600, Math.max(0, Number(tokens.expires_in) || 0));
        accessTokenCache.set(user.id, {
          credential: connection.encrypted_refresh_token,
          token: tokens.access_token,
          expiresAt: Date.now() + expiresIn * 1000
        });
        return tokens.access_token;
      };

      let accessToken = await getAccessToken();

      if (body.action === "status") {
        return reply({
          ok: true,
          connected: true,
          email: connection.gmail_email
        });
      }

      const gmail = async (path: string, method = "GET", payload?: unknown) => {
        const request = () => fetch(
          "https://gmail.googleapis.com/gmail/v1/users/me/" + path,
          {
            method,
            headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
            body: payload === undefined ? undefined : JSON.stringify(payload)
          }
        );
        let response = await request();
        if (response.status === 401 && method === "GET") {
          await response.body?.cancel().catch(() => {});
          accessToken = await getAccessToken(accessToken);
          response = await request();
        }
        if (response.status === 401) {
          if (accessTokenCache.get(user.id)?.token === accessToken) accessTokenCache.delete(user.id);
          throw new GoogleRefreshUnavailable();
        }
        if (!response.ok) throw new Error("Gmail API error");
        return await response.json();
      };

      if (body.action === "unreadCount") { const inbox = await gmail("labels/INBOX"); return reply({ok:true,count:inbox.messagesUnread}); }
      if (body.action === "signature") { const aliases=await gmail("settings/sendAs"); const alias=(aliases.sendAs||[]).find((a:any)=>a.isDefault)||(aliases.sendAs||[]).find((a:any)=>a.isPrimary); return reply({ok:true,signature:alias?.signature||""}); }
      if (body.action === "send") {
        if (typeof body.raw !== "string" || body.raw.length > 12000000 || !/^[A-Za-z0-9_-]+$/.test(body.raw)) return reply({error:"Neveljavno sporočilo ali prevelike priponke"},400);
        const sent = await gmail("messages/send","POST",{raw:body.raw,...(typeof body.threadId==="string"&&/^[a-zA-Z0-9_-]+$/.test(body.threadId)?{threadId:body.threadId}:{})});
        return reply({ok:true,id:sent.id});
      }
      if (body.action === "modify" || body.action === "attachment") {
        if (typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) return reply({error:"Neveljavno sporočilo"},400);
        const path="messages/"+encodeURIComponent(body.id);
        if(body.action==="attachment"){
          if(typeof body.attachmentId!=="string"|| !/^[A-Za-z0-9_-]{1,2048}$/.test(body.attachmentId))return reply({error:"Neveljavna priponka"},400);
          const file=await gmail(path+"/attachments/"+encodeURIComponent(body.attachmentId));
          return reply({ok:true,data:file.data});
        }
        const operations: Record<string,{addLabelIds:string[],removeLabelIds:string[]}> = {
          read:{addLabelIds:[],removeLabelIds:["UNREAD"]}, unread:{addLabelIds:["UNREAD"],removeLabelIds:[]},
          star:{addLabelIds:["STARRED"],removeLabelIds:[]}, unstar:{addLabelIds:[],removeLabelIds:["STARRED"]},
          archive:{addLabelIds:[],removeLabelIds:["INBOX"]}, inbox:{addLabelIds:["INBOX"],removeLabelIds:[]},
          spam:{addLabelIds:["SPAM"],removeLabelIds:["INBOX"]}
        };
        if(body.operation==="trash"||body.operation==="untrash")await gmail(path+"/"+body.operation,"POST",{});
        else if(Object.hasOwn(operations,body.operation))await gmail(path+"/modify","POST",operations[body.operation]);
        else return reply({error:"Neveljavno dejanje"},400);
        return reply({ok:true});
      }
      if (body.action === "list") {
        const allowed = [
          "INBOX", "SENT", "DRAFT", "SPAM",
          "TRASH", "STARRED", "IMPORTANT",
          "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES"
        ];

        const label = allowed.includes(body.label)
          ? body.label : "INBOX";

        const query = typeof body.q === "string" ? body.q.trim() : "";
        const params = new URLSearchParams({
          maxResults: "20",
          includeSpamTrash: "true"
        });

        if (query) {
          params.set("q", query);
        } else {
          params.set("labelIds", label);
        }

        if (typeof body.pageToken === "string") {
          params.set("pageToken", body.pageToken);
        }

        const list = await gmail(
          "messages?" + params.toString()
        );

        const messages = await Promise.all(
          (list.messages || []).map(async (m: { id: string }) => {
            const item = await gmail(
              "messages/" + encodeURIComponent(m.id) +
              "?format=metadata&metadataHeaders=From" +
              "&metadataHeaders=To&metadataHeaders=Subject" +
              "&metadataHeaders=Date"
            );

            return {
              id: item.id,
              snippet: item.snippet,
              labelIds: item.labelIds,
              headers: item.payload?.headers || []
            };
          })
        );

        return reply({
          ok: true,
          email: connection.gmail_email,
          messages,
          nextPageToken: list.nextPageToken || null
        });
      }

      if (body.action === "read") {
        if (typeof body.id !== "string" ||
            !/^[a-zA-Z0-9_-]{1,128}$/.test(body.id)) {
          return reply({ error: "Neveljavno sporocilo" }, 400);
        }

        const message = await gmail(
          "messages/" + encodeURIComponent(body.id) +
          "?format=full"
        );

        return reply({ ok: true, message });
      }
    }
    return reply({
      ok: true,
      message: "Uporabnik je pooblascen",
      googleReady: Boolean(clientId && clientSecret),
      encryptionReady
    });

  } catch (error) {
    if (error instanceof GoogleRefreshUnavailable) {
      return reply({code:"refresh_unavailable",error:"Dostopa do Gmaila trenutno ni mogoče obnoviti. Poskusi pozneje."}, 503);
    }
    if (error instanceof GoogleAccessRevoked || error instanceof GmailReauthorizationRequired) {
      return reply({
        code: "reauthorization_required",
        error: "Google je preklical Gmail dovoljenje. V Nastavitvah klikni »Poveži Gmail račun« in znova izberi svoj račun."
      }, 409);
    }
    return reply({ error: "Napaka strežnika" }, 500);
  }
});