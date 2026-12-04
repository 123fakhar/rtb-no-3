const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const NAME = "ACA D55";
const GRID_ID = "cmx6qv9cv06ur07jxqxbsf45q";
const STATES = [
  "AL", "AZ", "CO", "CT", "DC", "DE", "FL", "GA", "IA", "ID",
  "IN", "KS", "KY", "LA", "MO", "MS", "MT", "NC", "NE", "NH",
  "NV", "OH", "OK", "OR", "PA", "SC", "TN", "TX", "UT", "VA",
  "WI", "WV", "WY",
];

async function main() {
  const campaign = await prisma.campaign.findFirst({ where: { name: "ACA" }, select: { id: true } });
  const buyerData = {
    company: "Aspirant",
    provider: "callgrid",
    priority: 55,
    weight: 100,
    status: "ACTIVE",
    notes: "ACA transfers. Mon–Fri 9:30am–7pm ET. Selected states only. Transfer only when code is 1000. pstn=true returns a phone number.",
  };
  let buyer = await prisma.buyer.findFirst({ where: { name: NAME } });
  buyer = buyer
    ? await prisma.buyer.update({ where: { id: buyer.id }, data: buyerData })
    : await prisma.buyer.create({ data: { name: NAME, ...buyerData } });

  const data = {
    buyerId: buyer.id,
    campaignId: campaign?.id ?? null,
    provider: "callgrid",
    method: "GET",
    mode: "RTB",
    status: "ENABLED",
    baseUrl: `https://bid.callgrid.com/api/bid/${GRID_ID}`,
    apiKey: "",
    params: [
      { key: "CallerId", value: "{caller_number}" },
      { key: "ZipCode", value: "{caller_zip}" },
      { key: "state", value: "{caller_state}" },
    ],
    staticParams: { pstn: "true" },
    headers: {},
    extra: {
      sourceId: GRID_ID,
      integration: "aspirant-aca",
      subId: "Seagulls",
      states: STATES,
      hours: {
        label: "Mon–Fri 9:30am–7pm ET",
        windows: [{ days: [1, 2, 3, 4, 5], start: "09:30", end: "19:00" }],
      },
    },
  };
  const existing = await prisma.rtbConfig.findFirst({ where: { buyerId: buyer.id, name: NAME } });
  const config = existing
    ? await prisma.rtbConfig.update({ where: { id: existing.id }, data })
    : await prisma.rtbConfig.create({ data: { name: NAME, ...data } });
  console.log(JSON.stringify({ buyerId: buyer.id, configId: config.id, campaignId: campaign?.id ?? null }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
