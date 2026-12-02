import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

const api = "https://www.googleapis.com/drive/v3";
const uploads = "https://www.googleapis.com/upload/drive/v3";
const bucket = "project-attachments";
const thirtyDays = 30 * 24 * 60 * 60 * 1000;

type Attachment = {
  path: string;
  version: string;
  size: number;
  type: string | null;
};
type Snapshot = {
  revision: number;
  data: Record<string, unknown[]>;
  attachments: Attachment[];
};
type StoredFile = { key: string; driveId: string };

export class BackupError extends Error {}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(
    new Uint8Array(bytes),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}

function checked<T>(result: { data: T; error: unknown }, stage: string): T {
  if (result.error) {
    console.error("Drive backup database stage:", stage);
    throw new BackupError("Napaka pri branju ali shranjevanju stanja kopije.");
  }
  return result.data;
}

export async function backup(
  db: SupabaseClient,
  accessToken: string,
  runId: string,
) {
  const signal = AbortSignal.timeout(115_000);
  async function drive(url: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + accessToken);
    const response = await fetch(url, { ...init, headers, signal });
    if (!response.ok) {
      console.error("Drive backup HTTP status:", response.status);
      throw new BackupError(
        "Google Drive ni sprejel zahteve za varnostno kopijo.",
      );
    }
    return response;
  }

  async function fileMetadata(url: string, metadata: object, method = "POST") {
    return await drive(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metadata),
    });
  }

  let { folder_id: folder } = checked(
    await db.from("zagorc_drive_connection")
      .select("folder_id").eq("id", "zagorc").single(),
    "folder",
  );
  if (!folder) {
    const response = await fileMetadata(api + "/files?fields=id", {
      name: "kamenZAGI – Varnostne kopije",
      mimeType: "application/vnd.google-apps.folder",
    });
    folder = (await response.json()).id;
    checked(
      await db.from("zagorc_drive_connection").update({ folder_id: folder })
        .eq("id", "zagorc").eq("run_id", runId),
      "save folder",
    );
  }

  async function upload(
    name: string,
    type: string,
    size: number,
    body: BodyInit,
  ) {
    const start = await drive(
      uploads + "/files?uploadType=resumable&fields=id,size",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Upload-Content-Type": type,
          "X-Upload-Content-Length": String(size),
        },
        body: JSON.stringify({ name, parents: [folder] }),
      },
    );
    const location = start.headers.get("Location");
    if (
      !location || new URL(location).origin !== "https://www.googleapis.com"
    ) {
      throw new BackupError(
        "Google Drive ni vrnil veljavnega naslova za prenos.",
      );
    }
    const result = await drive(location, {
      method: "PUT",
      headers: { "Content-Type": type, "Content-Length": String(size) },
      body,
    });
    const file = await result.json();
    if (!file.id || Number(file.size) !== size) {
      throw new BackupError("Google Drive ni potrdil celotne datoteke.");
    }
    return file.id as string;
  }

  async function saveObject(
    key: string,
    name: string,
    type: string,
    size: number,
    read: () => Promise<BodyInit>,
  ): Promise<StoredFile> {
    const existing = checked(
      await db.from("zagorc_drive_objects").select("drive_id")
        .eq("object_key", key).maybeSingle(),
      "existing file",
    );
    if (existing) return { key, driveId: existing.drive_id };
    const driveId = await upload(name, type, size, await read());
    checked(
      await db.from("zagorc_drive_objects").insert({
        object_key: key,
        drive_id: driveId,
      }),
      "index file",
    );
    return { key, driveId };
  }

  const snapshot = checked(await db.rpc("zagorc_drive_snapshot"), "snapshot") as
    | Snapshot
    | null;
  if (!snapshot) {
    throw new BackupError("Podatki aplikacije za kopiranje niso na voljo.");
  }
  const collections = await Promise.all(
    Object.entries(snapshot.data).map(async ([name, rows]) => {
      if (!Array.isArray(rows)) {
        throw new BackupError("Podatki aplikacije imajo nepričakovano obliko.");
      }
      const body = new Blob([JSON.stringify(rows)], {
        type: "application/json",
      });
      return { name, body, key: "json-" + await digest(await body.text()) };
    }),
  );
  const files = await Promise.all(
    snapshot.attachments.map(async (attachment) => ({
      ...attachment,
      key: "file-" + await digest(JSON.stringify(attachment)),
    })),
  );
  const fingerprint = await digest(JSON.stringify([
    collections.map(({ name, key }) => [name, key]),
    files.map(({ key }) => key),
  ]));
  const current = checked(
    await db.from("zagorc_drive_versions").select("fingerprint")
      .is("superseded_at", null).maybeSingle(),
    "current version",
  );
  let manifestId: string | null = null;
  const keys = new Set<string>();
  if (current?.fingerprint !== fingerprint) {
    const data: Record<string, string> = {};
    for (const { body, key, name } of collections) {
      const file = await saveObject(
        key,
        key + ".json",
        body.type,
        body.size,
        () => Promise.resolve(body),
      );
      data[name] = file.driveId;
      keys.add(key);
    }
    const attachments = [];
    for (const { path, size, type, key, version } of files) {
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new BackupError("Velikost priponke ni znana.");
      }
      const mime = type || "application/octet-stream";
      const file = await saveObject(key, key, mime, size, async () => {
        const signed = checked(
          await db.storage.from(bucket).createSignedUrl(path, 120),
          "attachment URL",
        );
        if (!signed) throw new BackupError("Priponka ni na voljo.");
        const response = await fetch(signed.signedUrl, { signal });
        if (!response.ok || !response.body) {
          throw new BackupError("Priponke ni bilo mogoče prebrati.");
        }
        return size === 0 ? await response.arrayBuffer() : response.body;
      });
      keys.add(key);
      attachments.push({ path, size, type, version, driveId: file.driveId });
    }

    // Reject a snapshot if an attachment was replaced or deleted during transfer.
    const latest = checked(
      await db.rpc("zagorc_drive_snapshot"),
      "verify attachments",
    ) as Snapshot | null;
    if (
      JSON.stringify(latest?.attachments) !==
        JSON.stringify(snapshot.attachments)
    ) {
      throw new BackupError(
        "Priponke so se med kopiranjem spremenile. Poskusi znova.",
      );
    }
    const createdAt = new Date().toISOString();
    const manifest = new Blob([JSON.stringify(
      {
        format: "kamenzagi-drive-backup-v1",
        createdAt,
        revision: snapshot.revision,
        data,
        attachmentBucket: bucket,
        attachments,
      },
      null,
      2,
    )], { type: "application/json" });
    manifestId = await upload(
      "kamenZAGI-" + createdAt.replaceAll(":", "-") + ".json",
      manifest.type,
      manifest.size,
      manifest,
    );
  }
  checked(
    await db.rpc("zagorc_drive_commit", {
      p_run: runId,
      p_drive_id: manifestId,
      p_fingerprint: fingerprint,
      p_keys: [...keys],
    }),
    "commit",
  );

  const cutoff = new Date(Date.now() - thirtyDays).toISOString();
  const expired = checked(
    await db.from("zagorc_drive_versions").select("drive_id")
      .lt("superseded_at", cutoff).limit(100),
    "expired versions",
  );
  const trash = (id: string) =>
    fileMetadata(api + "/files/" + encodeURIComponent(id) + "?fields=id", {
      trashed: true,
    }, "PATCH");
  for (const { drive_id } of expired) {
    await trash(drive_id);
    checked(
      await db.from("zagorc_drive_versions").delete().eq("drive_id", drive_id),
      "prune version",
    );
  }
  const orphaned = checked(
    await db.rpc("zagorc_drive_expired_objects", { p_cutoff: cutoff }),
    "old files",
  );
  for (const { object_key, drive_id } of orphaned ?? []) {
    await trash(drive_id);
    checked(
      await db.from("zagorc_drive_objects").delete().eq(
        "object_key",
        object_key,
      ),
      "prune file",
    );
  }
}
