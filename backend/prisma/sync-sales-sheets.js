const fs = require("fs");
const ExcelJS = require("exceljs");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

function cell(value) {
  if (value == null || value instanceof Date) return "";
  if (typeof value === "object" && value.text) return String(value.text);
  if (typeof value === "object" && value.result != null) return cell(value.result);
  if (typeof value === "number") return String(Math.round(value));
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/\s+/g, " ").trim();
}

function digits(value) {
  return cell(value).replace(/\D/g, "");
}

function phoneKey(value) {
  const raw = digits(value);
  if (raw.length === 11 && raw.startsWith("1")) return raw.slice(1);
  if (raw.length > 11 && raw.startsWith("1")) return raw.slice(-10);
  return raw.length > 10 ? raw.slice(-10) : raw;
}

function campaignBucket(raw) {
  const text = String(raw || "").toLowerCase();
  if (text.includes("service")) return "Home Services";
  if (text.includes("auto")) return "Auto Insurance";
  if (text.includes("warranty")) return "Home Warranty";
  if (text.includes("home")) return "Home Insurance";
  if (text.includes("plumb")) return "Plumbing";
  if (text.includes("roof")) return "Roofing";
  if (text.includes("window")) return "Windows";
  if (text.includes("bath")) return "Bathroom";
  if (text.includes("hvac") || text.includes("haoc")) return "HVAC";
  return "";
}

function parseWhen(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  return null;
}

function findPhone(row) {
  for (const col of [2, 3, 4]) {
    const key = phoneKey(row.getCell(col).value);
    if (key.length >= 9 && key.length <= 10) return { phone: key, column: col };
  }
  return null;
}

function findCampaign(row) {
  for (let col = 1; col <= 14; col += 1) {
    const bucket = campaignBucket(cell(row.getCell(col).value));
    if (bucket) return bucket;
  }
  return "";
}

function parseSale(row) {
  const when = parseWhen(row.getCell(1).value);
  const found = findPhone(row);
  const campaign = findCampaign(row);
  if (!when || !found || !campaign) return null;
  const phoneInSecondColumn = found.column === 2;
  const agent = cell(row.getCell(phoneInSecondColumn ? 7 : 8).value);
  const closer = cell(row.getCell(phoneInSecondColumn ? 8 : 9).value);
  const first = cell(row.getCell(phoneInSecondColumn ? 3 : 4).value);
  const last = cell(row.getCell(phoneInSecondColumn ? 4 : 5).value);
  const zip = digits(row.getCell(phoneInSecondColumn ? 6 : 7).value);
  return {
    when,
    phone: found.phone,
    campaign,
    agent: agent || "Agent",
    closer: closer || "Closer",
    name: `${first} ${last}`.trim() || "Customer",
    state: cell(row.getCell(phoneInSecondColumn ? 5 : 6).value).slice(0, 8),
    zip: zip.slice(0, 10) || "00000",
    did: cell(row.getCell(phoneInSecondColumn ? 10 : 11).value).slice(0, 30),
    comment: cell(row.getCell(phoneInSecondColumn ? 11 : 12).value).slice(0, 2000),
  };
}

function near(times, when, windowMs) {
  return times.some((time) => Math.abs(time - when) <= windowMs);
}

async function main() {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) throw new Error("Pass the sales workbook path");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const rows = [];
  const auto = workbook.getWorksheet("AUTOHOME") || workbook.getWorksheet("AUTO/HOME");
  const home = workbook.getWorksheet("HOME SERVICES");
  if (auto) auto.eachRow((row) => { const parsed = parseSale(row); if (parsed) rows.push(parsed); });
  if (home) home.eachRow((row, number) => {
    if (number === 1 && !(row.getCell(1).value instanceof Date)) return;
    const parsed = parseSale(row);
    if (parsed) rows.push({ ...parsed, campaign: "Home Services" });
  });

  const campaigns = await prisma.campaign.findMany({ select: { id: true, name: true } });
  const campaignIds = new Map(campaigns.map((campaign) => [campaign.name, campaign.id]));
  const users = await prisma.user.findMany({ select: { id: true, name: true, role: true } });
  const admin = users.find((user) => user.role === "ADMIN") || users[0];
  if (!admin) throw new Error("No user available to own imported sales");
  const byName = new Map(users.map((user) => [user.name.toLowerCase().replace(/\s+/g, " "), user.id]));

  const existing = await prisma.crmEntry.findMany({
    where: { kind: "SALE", pingId: null, buyerId: null, status: "APPROVED" },
    select: { customerNumber: true, createdAt: true },
  });
  const seen = new Map();
  const exactTimes = new Set();
  const bookTimesAll = [];
  for (const entry of existing) {
    exactTimes.add(entry.createdAt.toISOString());
    bookTimesAll.push(entry.createdAt.getTime());
    const phone = phoneKey(entry.customerNumber);
    if (!phone) continue;
    const list = seen.get(phone) || [];
    list.push(entry.createdAt.getTime());
    seen.set(phone, list);
  }

  const batch = [];
  let skipped = 0;
  for (const row of rows) {
    const campaignId = campaignIds.get(row.campaign);
    if (!campaignId) continue;
    const times = seen.get(row.phone) || [];
    const wall = row.when.getTime();
    const asPkt = wall - 5 * 60 * 60 * 1000;
    if (exactTimes.has(row.when.toISOString()) || near(times, wall, 2 * 60 * 1000) || near(times, asPkt, 2 * 60 * 1000) || near(bookTimesAll, wall, 2 * 60 * 1000)) {
      skipped += 1;
      continue;
    }
    times.push(wall);
    seen.set(row.phone, times);
    exactTimes.add(row.when.toISOString());
    const owner = byName.get(row.closer.toLowerCase().replace(/\s+/g, " ")) || admin.id;
    batch.push({
      fronterName: row.agent.slice(0, 120),
      closerName: row.closer.slice(0, 120),
      customerName: row.name.slice(0, 120),
      customerNumber: row.phone,
      customerZip: row.zip,
      customerEmail: "",
      did: row.did,
      campaignId,
      comment: row.comment,
      kind: "SALE",
      status: "APPROVED",
      agentId: owner,
      reportedAt: row.when,
      createdAt: row.when,
    });
  }

  for (let index = 0; index < batch.length; index += 100) {
    await prisma.crmEntry.createMany({ data: batch.slice(index, index + 100) });
  }

  const book = await prisma.crmEntry.findMany({
    where: { kind: "SALE", pingId: null, buyerId: null, status: "APPROVED" },
    select: { customerNumber: true, createdAt: true },
  });
  const bookTimes = new Map();
  for (const entry of book) {
    const phone = phoneKey(entry.customerNumber);
    if (!phone) continue;
    const list = bookTimes.get(phone) || [];
    list.push(entry.createdAt.getTime());
    bookTimes.set(phone, list);
  }
  const pending = await prisma.crmEntry.findMany({
    where: {
      kind: "SALE",
      status: "PENDING",
      OR: [{ pingId: null }, { pingId: { not: "sheet-import" } }],
    },
    select: { id: true, customerNumber: true, createdAt: true },
  });
  const day = 24 * 60 * 60 * 1000;
  const approveIds = pending.filter((entry) => {
    const times = bookTimes.get(phoneKey(entry.customerNumber));
    if (!times) return false;
    const when = entry.createdAt.getTime();
    return near(times, when, day) || near(times, when + 5 * 60 * 60 * 1000, day) || near(times, when - 5 * 60 * 60 * 1000, day);
  }).map((entry) => entry.id);
  if (approveIds.length) {
    await prisma.crmEntry.updateMany({
      where: { id: { in: approveIds } },
      data: { status: "APPROVED", reviewedAt: new Date() },
    });
  }

  console.log(JSON.stringify({
    sheetRows: rows.length,
    skipped,
    imported: batch.length,
    approvedPending: approveIds.length,
    salesBook: book.length,
  }));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
}).finally(() => prisma.$disconnect());
