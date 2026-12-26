/* A student's own school record. A student and a parent read the same record from different places, so the screens take the place as a value. */
import { api, owner, store } from "./app.ts";
import type { ApiError } from "./api.ts";
import type { FileData, FileInfo } from "./types.ts";
import * as phone from "./native.ts";
import { act, button, h, sheet, small, toast } from "./ui.ts";

export interface Source { id: string; child: boolean; record: string; cards: string; files: string }
export const ownRecord = (id: string): Source => ({ id, child: false, record: "/student/" + id, cards: `/student/${id}/report-cards/`, files: `/student/${id}/files/` });
export const childRecord = (id: string): Source => ({ id, child: true, record: `/guardian/children/${id}/record`, cards: `/guardian/children/${id}/report-cards/`, files: `/guardian/children/${id}/files/` });

/* ---------- files ---------- */
export interface Download { id: string; name: string; path: string; mime: string; at: number }
const listKey = () => "downloads:" + owner();
export const downloads = () => store.read<Download[]>(listKey(), []);
export async function removeDownload(d: Download) { await phone.dropFile(d.path); store.write(listKey(), downloads().filter(x => x.id !== d.id)); }
export const downloaded = (id: string) => downloads().some(d => d.id === id);
/* Reads the file from the phone if it is already there, and from the school otherwise. */
export async function openFile(from: string, f: FileInfo) {
  let d = downloads().find(x => x.id === f.id);
  if (!d || !await phone.hasFile(d.path)) {
    const file = await api<FileData>(from + f.id, { timeout: 60_000 });
    d = { id: f.id, name: file.name, path: phone.filePath(owner(), f.id, file.name), mime: file.mime, at: Date.now() };
    await phone.keepFile(d.path, file.data);
    store.write(listKey(), [d, ...downloads().filter(x => x.id !== f.id)].slice(0, 100));
  }
  showFile(d);
}
export function showFile(d: Download) {
  sheet(d.name, () => {
    const box = h("div", { class: "stack" });
    if (d.mime.startsWith("image/")) void phone.readFile(d.path).then(data => box.prepend(h("img", { class: "figure", src: `data:${d.mime};base64,${data}`, alt: d.name })), () => {});
    box.append(small("Kept on this phone, so it opens with no internet."), button("Open", e => void act(e, () => phone.viewFile(d.path, async () => ({ name: d.name, mime: d.mime, data: await phone.readFile(d.path) }))), "primary"), ...(phone.native ? [button("Share", e => void act(e, () => phone.shareFile(d.path, d.name)), "plain", "share")] : []));
    return box;
  });
}

/* ---------- homework that hasn't been sent ---------- */
export interface Draft { student: string; assignment: string; title: string; answer: string; file: { name: string; path: string } | null; sending: boolean; problem: string }
export const draftKey = (student: string, assignment: string) => `draft:${owner()}:${student}:${assignment}`;
export const readDraft = (student: string, assignment: string) => store.read<Draft | null>(draftKey(student, assignment), null);
export const writeDraft = (d: Draft) => store.write(draftKey(d.student, d.assignment), d);
export async function dropDraft(d: Draft) { if (d.file) await phone.dropFile(d.file.path); store.removeItem(draftKey(d.student, d.assignment)); }
/* Sending the same work twice replaces it, so a lost reply is harmless. */
export async function sendDraft(d: Draft) {
  const file = d.file ? { name: d.file.name, data: await phone.readFile(d.file.path) } : undefined;
  await api(`/student/${d.student}/assignments/${d.assignment}`, { method: "POST", body: { answer: d.answer, ...(file ? { file } : {}) }, timeout: 60_000 });
  await dropDraft(d);
}
let sending = false;
/* When the connection returns: work the student has already handed in on the phone goes now. */
export async function sendDrafts() {
  if (sending) return 0; sending = true; let sent = 0;
  try {
    for (const key of store.keys(`draft:${owner()}:`)) {
      const d = store.read<Draft | null>(key, null);
      if (!d?.sending) continue;
      try { await sendDraft(d); sent++; toast(`“${d.title}” was handed in.`, "good"); }
      catch (error) { if ([0, 401, 429, 502, 504].includes((error as ApiError).status)) break; writeDraft({ ...d, sending: false, problem: (error as Error).message }); toast(`“${d.title}” wasn't accepted: ${(error as Error).message}`, "bad"); }
    }
  } finally { sending = false; }
  return sent;
}
