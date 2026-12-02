import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { PDFDocument, StandardFonts } from "npm:pdf-lib@1.17.1";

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
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    let page = pdf.addPage([595, 842]);
    let y = 800;
    const line = (text: string, size = 10) => {
      if (y < 45) {
        page = pdf.addPage([595, 842]);
        y = 800;
      }
      page.drawText(text.slice(0, 115), { x: 42, y, size, font });
      y -= size + 8;
    };
    line(title, 18);
    line(
      "Izpis varnostne kopije kamenZAGI • " +
        new Date().toLocaleDateString("sl-SI"),
      9,
    );
    y -= 10;
    for (const [index, row] of rows.entries()) {
      if (rows.length > 1) {
        line(
          `${index + 1}. ${
            String(row.name || row.number || row.id || "Zapis")
          }`,
          13,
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
          line(`${label}: ${text.slice(i, i + 100)}`);
        }
      }
      y -= 12;
    }
    return new Blob([await pdf.save()], { type: "application/pdf" });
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
        body: JSON.stringify({ name, parents: [parent] }),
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
      await db.from("zagorc_drive_objects").select("drive_id")
        .eq("object_key", key).maybeSingle(),
      "existing file",
    );
    if (existing) return { key, driveId: existing.drive_id };
    const driveId = await upload(name, type, size, await read(), parent);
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
    "readable-drive-v2",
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
      "readable-clients-" + await digest(await clientPdf.text()),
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
          `readable-${section}-${String(record.id)}-${await digest(
            await pdf.text(),
          )}`,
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
        `readable-measures-${projectId}-${await digest(await pdf.text())}`,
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
        "archive-" + key,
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
    for (const { path, size, type, key: originalKey, version } of files) {
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new BackupError("Velikost priponke ni znana.");
      }
      const mime = type || "application/octet-stream";
      const projectId = path.split("/")[0];
      const key = `${projectId}-${originalKey}`;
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
