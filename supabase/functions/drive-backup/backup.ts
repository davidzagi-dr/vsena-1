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
  printPdfs: Attachment[];
};
type StoredFile = { key: string; driveId: string };
type Row = Record<string, unknown>;

const upnPlain = (value: unknown) =>
  String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ").trim();
const money = (value: number) =>
  value.toLocaleString("sl-SI", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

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
    new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(value))),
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
  renew?: () => Promise<string>,
) {
  const signal = AbortSignal.timeout(115_000);
  const initialToken = accessToken;
  let renewal: Promise<string> | undefined;
  async function authorized(url: string, init: RequestInit = {}) {
    const used = accessToken;
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + used);
    const send = () => fetch(url, { ...init, headers, signal });
    const first = await send();
    // Never replay uploads, folder creation or metadata changes.
    if (!renew || first.status !== 401 || (init.method ?? "GET") !== "GET" || init.body) return first;
    if (used !== initialToken) return first;
    await first.body?.cancel().catch(() => {});
    renewal ??= renew();
    accessToken = await renewal;
    headers.set("Authorization", "Bearer " + accessToken);
    return send();
  }
  async function drive(url: string, init: RequestInit = {}) {
    const response = await authorized(url, init);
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

  async function driveFileExists(id: string) {
    const response = await authorized(
      `${api}/files/${encodeURIComponent(id)}?fields=id,trashed`,
    );
    if (response.status === 404) return false;
    if (!response.ok) {
      console.error("Drive backup file check HTTP status:", response.status);
      throw new BackupError("Google Drive ni mogel preveriti obstoječe kopije.");
    }
    const file = await response.json();
    return !!file.id && file.trashed !== true;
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

  // Match the stable ID already present in project folder names.
  async function projectFolderIndex(parent: string) {
    type Folder = { id: string; name: string };
    const byProject = new Map<string, Folder[]>();
    let pageToken = "";
    do {
      const query = new URLSearchParams({
        q: "'" + parent + "' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false",
        fields: "nextPageToken,files(id,name,appProperties)", pageSize: "1000",
      });
      if (pageToken) query.set("pageToken", pageToken);
      const page = await (await drive(api + "/files?" + query)).json();
      for (const file of page.files || []) {
        const id = file.appProperties?.zagorcProject || file.name.match(/ \(([^()]+)\)$/)?.[1];
        if (id) byProject.set(id, [...(byProject.get(id) || []), file]);
      }
      pageToken = page.nextPageToken || "";
    } while (pageToken);
    return async (id: string, name: string) => {
      const matches = byProject.get(id) || [];
      if (matches.length > 1) throw new BackupError("Na Driveu je več map za isti projekt. Pred nadaljevanjem preveri podvojene mape.");
      const previous = matches[0];
      if (!previous) return findOrCreateFolder(name, parent);
      if (previous.name !== name) await fileMetadata(api + "/files/" + encodeURIComponent(previous.id), {
        name, appProperties: { zagorcProject: id },
      }, "PATCH");
      return previous.id;
    };
  }

  function readableAttachmentName(basename: string) {
    const hex = basename.match(/^.+_\d+_((?:[a-fA-F0-9]{2})+)$/)?.[1];
    if (!hex) return basename;
    try {
      const bytes = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16));
      const name = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return name && !/[\u0000-\u001f/\\]/.test(name) ? name : basename;
    } catch { return basename; }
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

  async function makeDocumentPdf(
    record: Row,
    client: Row,
    company: Row,
    invoice: boolean,
  ) {
    const page: string[] = [];
    const text = (
      value: unknown,
      x: number,
      y: number,
      size = 9,
      bold = false,
    ) => {
      const clean = String(value ?? "").normalize("NFD").replace(
        /[\u0300-\u036f]/g,
        "",
      )
        .replace(/[–—•]/g, "-").replace(/€/g, "EUR").replace(
          /[^\x20-\x7E]/g,
          "?",
        )
        .replace(/[\\()]/g, "\\$&");
      page.push(
        `BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${
          clean.slice(0, 100)
        }) Tj ET`,
      );
    };
    const line = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      gray = 0.75,
    ) => {
      page.push(`${gray} G ${x1} ${y1} m ${x2} ${y2} l S 0 G`);
    };
    const number = String(record.number || "osnutek");
    const items = Array.isArray(record.items) ? record.items as Row[] : [];
    const subtotal = items.reduce(
      (sum, item) => sum + (Number(item.qty) || 0) * (Number(item.price) || 0),
      0,
    );
    const discount = Math.min(100, Math.max(0, Number(record.discount) || 0));
    const net = subtotal * (1 - discount / 100);
    const vat = Number(record.vat) || 0;
    const reverse = invoice && record.taxMode === "reverse";
    const due = reverse ? net : net * (1 + vat / 100);
    const companyName = String(
      company.name || "Kamnoseštvo Zagorc, ZAGI team d.o.o.",
    );
    const companyAddress = String(
      company.address || "Cesta komandanta Staneta 7, 1270 Litija",
    );
    const companyTax = String(company.tax || "SI27346650");
    const companyPhone = String(company.phone || "041 755 150");
    const companyEmail = String(company.email || "kamenzagi@gmail.com");
    const iban = String(company.iban || "SI56 0202 3026 2632 358");
    text("KAMNOSESTVO Zagorc", 42, 790, 18, true);
    text(companyName, 42, 770, 10, true);
    text(companyAddress, 42, 755);
    text("ID za DDV: " + companyTax, 42, 740);
    text("TRR: " + iban, 350, 770);
    text("Tel.: " + companyPhone, 350, 755);
    text(companyEmail, 350, 740);
    text("www.kamnosestvozagorc.si", 350, 725, 8);
    line(42, 726, 553, 726, 0.2);
    text("Naslovnik:", 42, 697);
    text(client.name || record.offerClientName || "", 42, 677, 13, true);
    text(client.address || record.offerClientAddress || "", 42, 660);
    text(client.phone || record.offerClientPhone || "", 42, 645);
    text(client.email || record.offerClientEmail || "", 42, 630);
    if (client.tax || record.offerClientTax) {
      text("ID za DDV: " + (client.tax || record.offerClientTax), 42, 615);
    }
    text(
      (invoice ? "RACUN ST. " : "PONUDBA ST. ") + number,
      350,
      697,
      15,
      true,
    );
    text("Stevilka: " + number, 350, 675);
    text("Kraj: " + String(record.issuePlace || "Litija"), 350, 660);
    text("Referenca: " + number, 350, 645);
    text("Datum: " + String(record.date || ""), 350, 630);
    text("Opravljeno: " + String(record.completion || "Po dogovoru"), 350, 615);
    text(
      (invoice ? "Rok placila: " : "Veljavnost: ") +
        String(record.dueDate || record.paymentTerms || "Po dogovoru"),
      350,
      600,
    );
    const tableTop = 570;
    page.push(`0.90 g 42 ${tableTop - 8} 511 24 re f 0 G`);
    text("Vrsta blaga oz. storitev", 48, tableTop, 8, true);
    text("Enota", 300, tableTop, 8, true);
    text("Kolicina", 355, tableTop, 8, true);
    text("Cena", 408, tableTop, 8, true);
    text("DDV", 455, tableTop, 8, true);
    text("Vrednost EUR", 495, tableTop, 8, true);
    let y = tableTop - 24;
    for (const item of items) {
      const qty = Number(item.qty) || 0;
      const price = Number(item.price) || 0;
      const value = qty * price;
      const desc = String(item.desc || "");
      text(desc, 48, y, 8);
      text(item.unit || "kom", 300, y, 8);
      text(money(qty), 355, y, 8);
      text(money(price), 408, y, 8);
      text(money(value * vat / 100), 455, y, 8);
      text(money(value), 495, y, 8);
      line(42, y - 7, 553, y - 7);
      y -= 25;
    }
    y = Math.min(y - 10, 340);
    const summary = (label: string, value: string, bold = false) => {
      text(label, 330, y, 9, bold);
      text(value, 475, y, 9, bold);
      line(325, y - 6, 553, y - 6);
      y -= 20;
    };
    summary("SKUPAJ brez DDV", money(subtotal), true);
    if (discount > 0) {
      summary(`Popust ${money(discount)} %`, "- " + money(subtotal - net));
      summary("Osnova po popustu", money(net));
    }
    summary(
      reverse ? `DDV ${vat}% (obracuna prejemnik)` : `DDV ${vat}%`,
      money(net * vat / 100),
    );
    page.push(`0.90 g 325 ${y - 6} 228 28 re f 0 G`);
    text("ZA PLACILO EUR", 333, y + 3, 11, true);
    text(money(due), 475, y + 3, 11, true);
    y -= 42;
    if (reverse) {
      text(
        "Obrnjena davcna obveznost po 76.a clenu ZDDV-1. DDV obracuna prejemnik.",
        42,
        y,
        8,
      );
      y -= 15;
    }
    text("Pri placilu v sklic napisite: SI 00 " + number, 42, y, 9, true);
    text(invoice ? "Racun izdal:" : "Ponudbo pripravil:", 42, y - 45, 9);
    text("Zagorc Bostjan", 42, y - 65, 10, true);
    if (invoice && record.number && record.status !== "Storniran") {
      const cents = Math.round(due * 100);
      const cleanIban = iban.replace(/\s/g, "").toUpperCase();
      if (
        /^SI[0-9]{17}$/.test(cleanIban) && cents > 0 && cents <= 99999999999
      ) {
        const address = String(companyAddress).split(",").map((x) => x.trim());
        const fields = [
          "UPNQR",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          String(cents).padStart(11, "0"),
          "",
          "",
          "IVPT",
          upnPlain("Placilo racuna " + number).slice(0, 42),
          "",
          cleanIban,
          "SI00" + number.replace(/[^0-9-]/g, ""),
          upnPlain(companyName).slice(0, 33),
          upnPlain(address[0]).slice(0, 33),
          upnPlain(address.slice(1).join(" ")).slice(0, 33),
        ];
        const payload = fields.join("\n") + "\n";
        const qr = await import("npm:qrcode-generator@1.4.4");
        const generator = (qr.default as unknown as (
          type: number,
          level: string,
        ) => {
          addData(value: string, mode: string): void;
          make(): void;
          getModuleCount(): number;
          isDark(row: number, col: number): boolean;
        })(15, "M");
        generator.addData(
          payload + String(payload.length).padStart(3, "0") + "\n",
          "Byte",
        );
        generator.make();
        const modules = generator.getModuleCount();
        const cell = 2.4;
        const originX = 42;
        const originY = 75;
        page.push(
          `0 g ${originX - 3} ${originY - 3} ${modules * cell + 6} ${
            modules * cell + 6
          } re f 1 g`,
        );
        for (let row = 0; row < modules; row++) {
          for (let col = 0; col < modules; col++) {
            if (generator.isDark(row, col)) {
              page.push(
                `${originX + col * cell} ${
                  originY + (modules - row - 1) * cell
                } ${cell} ${cell} re f`,
              );
            }
          }
        }
        page.push("0 g");
        text("Skensirajte z mobilno banko", 210, 135, 9, true);
        text("Placilo: " + money(due) + " EUR", 210, 117, 9);
        text("Sklic: SI00 " + number, 210, 99, 9);
        text("Prejemnik: " + companyName, 210, 81, 8);
      }
    }
    text(
      `${companyName} | Osnovni kapital 7.500,00 EUR | Okrozno sodisce v Ljubljani | Maticna stevilka 8150460000`,
      42,
      28,
      7,
    );
    const commands = page.join("\n");
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>",
      `<< /Length ${commands.length} >>\nstream\n${commands}\nendstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ];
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

  // Protect the previous bytes before PATCH replaces the head of a binary file.
  async function pinPreviousRevision(fileId: string) {
    const fileUrl = api + "/files/" + encodeURIComponent(fileId);
    const head = await (await drive(fileUrl + "?fields=headRevisionId")).json();
    if (!head.headRevisionId) throw new BackupError("Prejšnje različice datoteke ni mogoče določiti.");
    const revisionUrl = fileUrl + "/revisions/" + encodeURIComponent(head.headRevisionId);
    const revision = await (await drive(revisionUrl + "?fields=keepForever")).json();
    const key = { drive_id: fileId, revision_id: head.headRevisionId };
    const previous = checked(await db.from("zagorc_drive_pins").select("revision_id")
      .match(key).maybeSingle(), "existing pin");
    // A pin set by the owner belongs to them.
    if (revision.keepForever && !previous) return;
    checked(await db.from("zagorc_drive_pins").upsert({
      ...key, retain_until: new Date(Date.now() + thirtyDays).toISOString(),
    }), "revision retention");
    if (!revision.keepForever) {
      await fileMetadata(revisionUrl, { keepForever: true }, "PATCH");
    }
  }

  async function saveObject(
    key: string,
    name: string,
    type: string,
    size: number,
    read: () => Promise<BodyInit>,
    parent = folder,
    previousGeneratedName?: string,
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
    if (bytes.length !== size) throw new BackupError("Velikost prenesene datoteke se ne ujema z izvirnikom.");
    const contentHash = await digestBytes(bytes);
    const targetExists = existing ? await driveFileExists(existing.drive_id) : false;
    if (existing?.content_hash === contentHash && targetExists) {
      if (previousGeneratedName && previousGeneratedName !== name) {
        const metaUrl = api + "/files/" + encodeURIComponent(existing.drive_id) + "?fields=name";
        const metadata = await (await drive(metaUrl)).json();
        if (metadata.name === previousGeneratedName) await fileMetadata(metaUrl, { name }, "PATCH");
      }
      return { key, driveId: existing.drive_id };
    }
    if (targetExists && existing) await pinPreviousRevision(existing.drive_id);
    const driveId = await upload(
      name,
      type,
      bytes.length,
      bytes,
      parent,
      targetExists ? existing?.drive_id || null : null,
    );
    const saved = existing
      ? await db.from("zagorc_drive_objects").update({
        drive_id: driveId,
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

  async function downloadStorageFile(
    path: string,
    size: number,
  ): Promise<Blob> {
    const signed = checked(
      await db.storage.from(bucket).createSignedUrl(path, 120),
      "printed PDF URL",
    );
    if (!signed) throw new BackupError("Tiskalnega PDF-ja ni mogoče prebrati.");
    const response = await fetch(signed.signedUrl, { signal });
    if (!response.ok) {
      throw new BackupError("Tiskalnega PDF-ja ni mogoče prenesti.");
    }
    const file = await response.blob();
    if (file.size !== size || file.type !== "application/pdf") {
      throw new BackupError("Tiskalni PDF ni popoln.");
    }
    return file;
  }

  const snapshot = checked(await db.rpc("zagorc_drive_snapshot"), "snapshot") as
    | Snapshot
    | null;
  if (!snapshot) {
    throw new BackupError("Podatki aplikacije za kopiranje niso na voljo.");
  }
  const files = await Promise.all(
    snapshot.attachments.map(async (attachment) => ({
      ...attachment,
      key: "file-" + await digest(JSON.stringify(attachment)),
    })),
  );
  const printPdfs = snapshot.printPdfs || [];

  const pdfByPath = new Map(printPdfs.map(file => [file.path, file]));
  function requiredPrint(type: "projects" | "offers" | "invoices", id: unknown) {
    const file = pdfByPath.get(`backup-prints/${type}/${String(id)}.pdf`);
    if (!file) {
      throw new BackupError(
        "Manjka PDF, ki ga ustvari tisk iz aplikacije. Odpri Nastavitve, zaženi varnostno kopijo in počakaj, da pripravi tiskalne PDF-je.",
      );
    }
    if (!Number.isSafeInteger(file.size) || file.size <= 0 ||
      file.type !== "application/pdf") {
      throw new BackupError("Tiskalni PDF ni popoln.");
    }
    return file;
  }
  // Reject incomplete source manifests before creating folders or changing any
  // Drive bytes. A later network failure may still require an idempotent retry.
  const clients = snapshot.data.clients as Row[];
  const projects = snapshot.data.projects as Row[];
  const offers = snapshot.data.offers as Row[];
  const invoices = snapshot.data.invoices as Row[];
  for (const offer of offers) requiredPrint("offers", offer.id);
  for (const invoice of invoices) requiredPrint("invoices", invoice.id);
  const measuredProjects = new Set(projects.filter(project =>
    project.measurements && typeof project.measurements === "object" &&
    Object.keys(project.measurements).length > 0
  ).map(project => String(project.id)));
  for (const id of measuredProjects) requiredPrint("projects", id);
  for (const file of files) {
    if (!Number.isSafeInteger(file.size) || file.size < 0) {
      throw new BackupError("Velikost priponke ni znana.");
    }
  }

  const connection = checked(
    await db.from("zagorc_drive_connection")
      .select("folder_id").eq("id", "zagorc").single(),
    "folder",
  );
  if (!connection || !Object.hasOwn(connection, "folder_id")) {
    throw new BackupError("Manjkajo podatki o povezavi z Google Drive.");
  }
  let folder = connection.folder_id;
  if (!folder || !(await driveFileExists(folder))) {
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
  const fingerprint = await digest(JSON.stringify([
    "readable-drive-v9",
    snapshot.data.clients,
    snapshot.data.projects,
    snapshot.data.offers,
    snapshot.data.invoices,
    files.map(({ key }) => key),
    printPdfs.map(({ path, version }) => [path, version]),
  ]));
  const current = checked(
    await db.from("zagorc_drive_versions").select("fingerprint,object_keys,drive_id")
      .is("superseded_at", null).maybeSingle(),
    "current version",
  );
  const keys = new Set<string>();
  let rebuilt = false;
  let currentVersionComplete = !!current;
  if (currentVersionComplete && current) {
    const currentKeys = Array.isArray(current.object_keys)
      ? current.object_keys as string[]
      : [];
    if (!currentKeys.length) currentVersionComplete = false;
    const stored = currentKeys.length
      ? checked(
        await db.from("zagorc_drive_objects").select("object_key,drive_id")
          .in("object_key", currentKeys),
        "current objects",
      ) || []
      : [];
    if (stored.length !== currentKeys.length) currentVersionComplete = false;
    if (currentVersionComplete) {
      const available = await Promise.all(
        stored.map((item: { drive_id: string }) =>
          driveFileExists(item.drive_id)
        ),
      );
      currentVersionComplete = available.every(Boolean);
    }
  }
  if (current?.fingerprint !== fingerprint || !currentVersionComplete) {
    rebuilt = true;
    for (const key of (current?.object_keys as string[] || [])) {
      if (key.startsWith("archive-")) keys.add(key);
    }
    const rootFolders: Record<string, string> = {};
    for (const name of ["Stranke", "Ponudbe", "Računi", "Projekti"]) {
      rootFolders[name] = await findOrCreateFolder(name, folder);
    }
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
        const type = section === "Ponudbe" ? "offers" : "invoices";
        const cached = requiredPrint(type, record.id);
        const pdf = await downloadStorageFile(cached.path, cached.size);
        const file = await saveObject(
          `print-pdf-${type}-${String(record.id)}`,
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
    const resolveProjectFolder = await projectFolderIndex(rootFolders["Projekti"]);
    for (const project of projects) {
      const projectId = String(project.id);
      const projectFolder = await resolveProjectFolder(
        projectId, `${String(project.name || "Projekt")} (${projectId})`,
      );
      projectFolders.set(projectId, projectFolder);
      if (measuredProjects.has(projectId)) {
        const cached = requiredPrint("projects", projectId);
        const pdf = await downloadStorageFile(cached.path, cached.size);
        const file = await saveObject(
          `print-pdf-project-${projectId}`,
          "Mere projekta.pdf",
          pdf.type,
          pdf.size,
          () => Promise.resolve(pdf),
          projectFolder,
        );
        keys.add(file.key);
      }
    }

    for (const { path, size, type } of files) {
      const mime = type || "application/octet-stream";
      const projectId = path.split("/")[0];
      const key = `attachment-${path}`;
      const storedName = path.split("/").at(-1) || "Slika";
      const originalName = readableAttachmentName(storedName);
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
      }, projectFolders.get(projectId) || rootFolders["Projekti"], storedName);
      keys.add(key);
    }

    // Reject a snapshot if an attachment was replaced or deleted during transfer.
    const latest = checked(
      await db.rpc("zagorc_drive_snapshot"),
      "verify attachments",
    ) as Snapshot | null;
    if (
      JSON.stringify(latest?.attachments) !==
        JSON.stringify(snapshot.attachments) ||
      JSON.stringify(latest?.printPdfs) !== JSON.stringify(snapshot.printPdfs)
    ) {
      throw new BackupError(
        "Priponke so se med kopiranjem spremenile. Poskusi znova.",
      );
    }
  }
  checked(
    await db.rpc("zagorc_drive_checkpoint", {
      p_run: runId,
      p_revision: snapshot.revision,
      p_fingerprint: fingerprint,
      p_keys: rebuilt ? [...keys] : (current?.object_keys as string[] || []),
    }),
    "commit",
  );

  const cutoff = new Date(Date.now() - thirtyDays).toISOString();
  const expired = checked(
    await db.from("zagorc_drive_versions").select("drive_id")
      .lt("superseded_at", cutoff).limit(100),
    "expired versions",
  );
  if (!Array.isArray(expired) || expired.some(row => typeof row?.drive_id !== "string" || !row.drive_id.trim())) {
    throw new BackupError("Ni mogoče varno preveriti starih različic kopije.");
  }
  const trash = (id: string) =>
    fileMetadata(api + "/files/" + encodeURIComponent(id) + "?fields=id", {
      trashed: true,
    }, "PATCH");
  for (const { drive_id } of expired) {
    await trash(drive_id);
    checked(
      await db.from("zagorc_drive_versions").delete().eq("drive_id", drive_id)
        .lt("superseded_at", cutoff),
      "prune version",
    );
  }
  const orphaned = checked(
    await db.rpc("zagorc_drive_expired_objects", { p_cutoff: cutoff }),
    "old files",
  );
  const retainedKeys = rebuilt ? keys : new Set(current?.object_keys ?? []);
  for (const { object_key, drive_id } of orphaned ?? []) {
    if (retainedKeys.has(object_key)) {
      throw new BackupError("Trenutna kopija še uporablja datoteko za čiščenje.");
    }
    await trash(drive_id);
    checked(
      await db.from("zagorc_drive_objects").delete().eq(
        "object_key",
        object_key,
      ).eq("drive_id", drive_id).lt("retired_at", cutoff),
      "prune file",
    );
  }
}
