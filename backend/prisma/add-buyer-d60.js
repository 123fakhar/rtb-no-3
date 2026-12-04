const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const NAME = "Buyer D60 Home Insurance";
const GRID_ID = "cmx3tppft044l07idj52qcyon";

async function main() {
  const campaign = await prisma.campaign.findFirst({
    where: { name: "Home Insurance" },
    select: { id: true },
  });
  const buyerData = {
    company: "1-800-Insurance",
    provider: "callgrid",
    priority: 1,
    weight: 100,
    status: "ACTIVE",
    notes: "Homeowners insurance inbound. Nationwide. 24/7. Caller ID must be 10 digits. Duplicate callers are not re-bid for 30 days.",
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
      { key: "zip", value: "{caller_zip}" },
      { key: "state", value: "{caller_state}" },
    ],
    staticParams: {},
    headers: {},
    extra: {
      sourceId: GRID_ID,
      integration: "1800ins-home",
      subId: "Seagulls",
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
