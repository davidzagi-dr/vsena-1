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
type Row = Record<string, unknown>;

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
async function digestBytes(value: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", value)),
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

  async function findOrCreateFolder(name: string, parent: string) {
    const q = new URLSearchParams({
      q: `name='${
        name.replaceAll("'", "\\'")
      }' and mimeType='application/vnd.google-apps.folder' and '${parent}' in parents and trashed=false`,
      fields: "files(id)",
      pageSize: "1",
    });
    const found = await drive(`${api}/files?${q}`);
    const matches = await found.json();
    if (matches.files?.[0]?.id) return matches.files[0].id as string;
    const created = await fileMetadata(api + "/files?fields=id", {
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parent],
    });
    return (await created.json()).id as string;
  }

  async function makePdf(title: string, rows: Row[]) {
    const plain = (value: string) =>
      value.normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[–—•]/g, "-")
        .replace(/€/g, "EUR")
        .replace(/[^\x20-\x7E]/g, "?");
    const lines = [
      title,
      "Izpis varnostne kopije kamenZAGI",
      "",
    ];
    for (const [index, row] of rows.entries()) {
      if (rows.length > 1) {
        lines.push(
          `${index + 1}. ${
            String(row.name || row.number || row.id || "Zapis")
          }`,
        );
      }
      for (const [key, value] of Object.entries(row)) {
        if (
          value === null || value === undefined || value === "" || key === "id"
        ) continue;
        const label = key.replace(/([A-Z])/g, " $1");
        const text = typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
        for (let i = 0; i < text.length; i += 100) {
          lines.push(`${label}: ${text.slice(i, i + 100)}`);
        }
      }
      lines.push("");
    }
    const pages = Array.from({
      length: Math.max(1, Math.ceil(lines.length / 55)),
    }, (_, i) => lines.slice(i * 55, (i + 1) * 55));
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [" +
      pages.map((_, i) => `${3 + i * 2} 0 R`).join(" ") + "] /Count " +
      pages.length + " >>",
    ];
    for (const [index, pageLines] of pages.entries()) {
      const pageId = 3 + index * 2;
      const contentId = pageId + 1;
      const stream = [
        "BT",
        "/F1 10 Tf",
        "50 790 Td",
        ...pageLines.map((value, i) =>
          `${i ? "0 -13 Td " : ""}(${
            plain(value).slice(0, 110).replace(/[\\()]/g, "\\$&")
          }) Tj`
        ),
        "ET",
      ].join("\n");
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${
          3 + pages.length * 2
        } 0 R >> >> /Contents ${contentId} 0 R >>`,
      );
      objects.push(
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      );
    }
    objects.push(
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    );
    let output = "%PDF-1.4\n%ASCII\n";
    const offsets = [0];
    for (const [i, object] of objects.entries()) {
      offsets.push(output.length);
      output += `${i + 1} 0 obj\n${object}\nendobj\n`;
    }
    const xref = output.length;
    output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    output += offsets.slice(1).map((offset) =>
      `${String(offset).padStart(10, "0")} 00000 n \n`
    ).join("");
    output += `trailer\n<< /Size ${
      objects.length + 1
    } /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([output], { type: "application/pdf" });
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
    parent = folder,
    existingId: string | null = null,
  ) {
    const start = await drive(
      uploads +
        (existingId ? "/files/" + encodeURIComponent(existingId) : "/files") +
        "?uploadType=resumable&fields=id,size",
      {
        method: existingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Upload-Content-Type": type,
          "X-Upload-Content-Length": String(size),
        },
        body: JSON.stringify(
          existingId ? { name } : { name, parents: [parent] },
        ),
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
    parent = folder,
  ): Promise<StoredFile> {
    const existing = checked(
      await db.from("zagorc_drive_objects").select("drive_id,content_hash")
        .eq("object_key", key).maybeSingle(),
      "existing file",
    );
    const body = await read();
    const bytes = body instanceof Blob
      ? new Uint8Array(await body.arrayBuffer())
      : body instanceof ArrayBuffer
      ? new Uint8Array(body)
      : body instanceof Uint8Array
      ? body
      : new Uint8Array(await new Response(body).arrayBuffer());
    const contentHash = await digestBytes(bytes);
    if (existing?.content_hash === contentHash) {
      return { key, driveId: existing.drive_id };
    }
    const driveId = await upload(
      name,
      type,
      bytes.length,
      bytes,
      parent,
      existing?.drive_id || null,
    );
    const saved = existing
      ? await db.from("zagorc_drive_objects").update({
        content_hash: contentHash,
      }).eq("object_key", key)
      : await db.from("zagorc_drive_objects").insert({
        object_key: key,
        drive_id: driveId,
        content_hash: contentHash,
      });
    checked(saved, "index file");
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
    "readable-drive-v3",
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
    const rootFolders: Record<string, string> = {};
    for (
      const name of ["Stranke", "Ponudbe", "Računi", "Projekti", "Arhiv kopije"]
    ) {
      rootFolders[name] = await findOrCreateFolder(name, folder);
    }
    const clients = snapshot.data.clients as Row[];
    const projects = snapshot.data.projects as Row[];
    const offers = snapshot.data.offers as Row[];
    const invoices = snapshot.data.invoices as Row[];
    const clientPdf = await makePdf("Seznam strank", clients);
    const clientFile = await saveObject(
      "readable-clients",
      "Seznam strank.pdf",
      clientPdf.type,
      clientPdf.size,
      () => Promise.resolve(clientPdf),
      rootFolders["Stranke"],
    );
    keys.add(clientFile.key);

    for (
      const [section, records] of [["Ponudbe", offers], [
        "Računi",
        invoices,
      ]] as const
    ) {
      for (const record of records) {
        const pdf = await makePdf(
          `${section} ${String(record.number || "osnutek")}`,
          [record],
        );
        const file = await saveObject(
          `readable-${section}-${String(record.id)}`,
          `${section === "Ponudbe" ? "Ponudba" : "Racun"} ${
            String(record.number || record.id)
          }.pdf`,
          pdf.type,
          pdf.size,
          () => Promise.resolve(pdf),
          rootFolders[section],
        );
        keys.add(file.key);
      }
    }

    const projectFolders = new Map<string, string>();
    for (const project of projects) {
      const projectId = String(project.id);
      const projectFolder = await findOrCreateFolder(
        `${String(project.name || "Projekt")} (${projectId})`,
        rootFolders["Projekti"],
      );
      projectFolders.set(projectId, projectFolder);
      const measurements =
        project.measurements && typeof project.measurements === "object"
          ? Object.entries(project.measurements as Row).map((
            [name, value],
          ) => ({ name, value }))
          : [];
      const pdf = await makePdf(
        `Mere projekta ${String(project.name || projectId)}`,
        measurements,
      );
      const file = await saveObject(
        `readable-measures-${projectId}`,
        "Mere projekta.pdf",
        pdf.type,
        pdf.size,
        () => Promise.resolve(pdf),
        projectFolder,
      );
      keys.add(file.key);
    }

    for (const { body, key, name } of collections) {
      const file = await saveObject(
        "archive-" + name,
        key + ".json",
        body.type,
        body.size,
        () => Promise.resolve(body),
        rootFolders["Arhiv kopije"],
      );
      data[name] = file.driveId;
      keys.add(file.key);
    }
    const attachments = [];
    for (const { path, size, type, version } of files) {
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new BackupError("Velikost priponke ni znana.");
      }
      const mime = type || "application/octet-stream";
      const projectId = path.split("/")[0];
      const key = `attachment-${path}`;
      const originalName = path.split("/").at(-1) || "Slika";
      const file = await saveObject(key, originalName, mime, size, async () => {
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
      }, projectFolders.get(projectId) || rootFolders["Projekti"]);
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
    const manifest = await makePdf("Kazalo varnostne kopije", [
      { ustvarjeno: createdAt, revizijaPodatkov: snapshot.revision },
      ...Object.entries(snapshot.data).map(([name, rows]) => ({
        zbirka: name,
        številoZapisov: rows.length,
      })),
      ...attachments.map(({ path, size, type }) => ({
        projektnaPriponka: path,
        velikostBajtov: size,
        vrsta: type,
      })),
      {
        navodilo:
          "Stranke, Ponudbe, Računi in Projekti so shranjeni v istoimenskih mapah.",
      },
    ]);
    manifestId = await upload(
      "Kazalo kopije " + createdAt.replaceAll(":", "-") + ".pdf",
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
