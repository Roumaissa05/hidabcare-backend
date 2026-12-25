import { Router } from "express";
import { prisma } from "./db.js";
import { requireAuth } from "./auth.js";

export const m1 = Router();

const toHidabId = (seq) => `HC-${String(seq).padStart(6, "0")}`;
const toSeq = (id) => (/^HC-\d{6,}$/.test(id) ? Number(id.slice(3)) : null);

const include = { identifiers: true, duplicates: true };
const view = (p) => ({
  hidabId: toHidabId(p.seq),
  firstName: p.firstName,
  lastName: p.lastName,
  birthDate: p.birthDate.toISOString().slice(0, 10),
  phone: p.phone,
  identifiers: p.identifiers.map(({ system, value }) => ({ system, value })),
  aliases: p.duplicates.map((d) => toHidabId(d.seq)), // old IDs merged into this one
});

// Follow a merged record to the surviving one
async function findMaster(seq) {
  if (seq === null) return null;
  const p = await prisma.patient.findUnique({ where: { seq }, include });
  return p?.mergedIntoId ? findMaster(p.mergedIntoId) : p;
}

m1.post("/", requireAuth("STAFF"), async (req, res) => {
  const { firstName, lastName, birthDate, phone } = req.body ?? {};
  const date = new Date(birthDate);
  if (!firstName || !lastName || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || isNaN(date))
    return res.status(400).json({ error: "firstName, lastName and birthDate (YYYY-MM-DD) are required" });
  const p = await prisma.patient.create({
    data: { firstName, lastName: lastName.toUpperCase(), birthDate: date, phone },
    include,
  });
  res.status(201).json(view(p));
});

// Search: ?name=ben&birthDate=1985-03-12  or  ?system=BBA&value=12345678
m1.get("/", requireAuth("STAFF"), async (req, res) => {
  const { name, birthDate, system, value } = req.query;
  const where = { mergedIntoId: null };
  if (name) where.lastName = { contains: String(name), mode: "insensitive" };
  if (birthDate) {
    const date = new Date(String(birthDate));
    if (isNaN(date)) return res.status(400).json({ error: "Bad birthDate" });
    where.birthDate = date;
  }
  if (system && value) where.identifiers = { some: { system: String(system), value: String(value) } };
  const rows = await prisma.patient.findMany({ where, include, take: 50 });
  res.json(rows.map(view));
});

m1.get("/:id", requireAuth(), async (req, res) => {
  const p = await findMaster(toSeq(req.params.id));
  if (req.user.role !== "STAFF") {
    // A patient sees only their own file, including after a merge
    const own = await findMaster(toSeq(req.user.patientId ?? ""));
    if (!p || own?.seq !== p.seq) return res.status(403).json({ error: "Forbidden" });
  }
  if (!p) return res.status(404).json({ error: "Patient not found" });
  res.json(view(p));
});

// Cross-reference another system's ID (change request: 4th clinic)
m1.post("/:id/identifiers", requireAuth("STAFF"), async (req, res) => {
  const p = await findMaster(toSeq(req.params.id));
  const { system, value } = req.body ?? {};
  if (!p) return res.status(404).json({ error: "Patient not found" });
  if (!system || !value) return res.status(400).json({ error: "system and value are required" });
  try {
    await prisma.patientIdentifier.create({
      data: { system: String(system), value: String(value), patientSeq: p.seq },
    });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Identifier already linked" });
    throw e;
  }
  res.status(201).json({ hidabId: toHidabId(p.seq), system, value });
});

m1.post("/:id/merge", requireAuth("STAFF"), async (req, res) => {
  const keep = await findMaster(toSeq(req.params.id));
  const dup = await findMaster(toSeq(String(req.body?.duplicateId)));
  if (!keep || !dup) return res.status(404).json({ error: "Patient not found" });
  if (keep.seq === dup.seq) return res.status(400).json({ error: "Already the same patient" });

  await prisma.$transaction([
    prisma.patientIdentifier.updateMany({ where: { patientSeq: dup.seq }, data: { patientSeq: keep.seq } }),
    // Records merged earlier into the duplicate now point to the survivor
    prisma.patient.updateMany({ where: { mergedIntoId: dup.seq }, data: { mergedIntoId: keep.seq } }),
    prisma.patient.update({ where: { seq: dup.seq }, data: { mergedIntoId: keep.seq } }),
  ]);
  res.json(view(await findMaster(keep.seq)));
});
