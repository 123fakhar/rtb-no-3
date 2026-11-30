const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const NAME = "Buyer D14 Home Insurance";
const RTB_ID = "d03270fc3adf40acb1b61e82e917c968";

async function main() {
  const campaign = await prisma.campaign.findFirst({
    where: { name: "Home Insurance" },
    select: { id: true },
  });
  const previous = await prisma.buyer.findMany({
    where: { name: { contains: "D14" } },
    select: { id: true, name: true },
  });
  const removed = [];
  for (const buyer of previous) {
    if (buyer.name === NAME || !/\bD14\b/.test(buyer.name)) continue;
    await prisma.buyer.delete({ where: { id: buyer.id } });
    removed.push(buyer.name);
  }

  const buyerData = {
    company: "Home Insurance",
    provider: "ringba",
    priority: 1,
    weight: 100,
    status: "ACTIVE",
    notes: "Home Ins xfers. Ringba inbound.",
  };
  let buyer = await prisma.buyer.findFirst({ where: { name: NAME } });
  buyer = buyer
    ? await prisma.buyer.update({ where: { id: buyer.id }, data: buyerData })
    : await prisma.buyer.create({ data: { name: NAME, ...buyerData } });

  const data = {
    buyerId: buyer.id,
    campaignId: campaign?.id ?? null,
    provider: "ringba",
    method: "GET",
    mode: "rtb",
    status: "ENABLED",
    baseUrl: `https://rtb.ringba.com/v1/production/${RTB_ID}.json`,
    apiKey: "",
    params: [
      { key: "CID", value: "{caller_id}" },
      { key: "zipcode", value: "{caller_zip}" },
      { key: "exposeCallerId", value: "yes" },
      { key: "homeowner", value: "" },
      { key: "property_type", value: "" },
    ],
    staticParams: {},
    headers: {},
    extra: {
      rtbId: RTB_ID,
      publisherId: "",
      trafficSourceId: "",
      trackdriveNumber: "",
      providerCampaignId: "",
      campaignKey: "",
      pingEndpoint: "",
      postEndpoint: "",
    },
  };
  const existing = await prisma.rtbConfig.findFirst({ where: { buyerId: buyer.id, name: NAME } });
  const config = existing
    ? await prisma.rtbConfig.update({ where: { id: existing.id }, data })
    : await prisma.rtbConfig.create({ data: { name: NAME, ...data } });
  console.log(JSON.stringify({ removed, buyerId: buyer.id, configId: config.id, campaignId: campaign?.id ?? null }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
