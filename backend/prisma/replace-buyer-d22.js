const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const OFFERS = [
  {
    name: "Auto Insurance 22",
    company: "Auto Insurance",
    campaignName: "Auto Insurance",
    gridId: "cmu1dps8i01ov07l6k282n1sq",
  },
  {
    name: "Home Insurance 22",
    company: "Home Insurance",
    campaignName: "Home Insurance",
    gridId: "cmt1sr1nm03ck07l4b4lc4q59",
  },
];

function isOldD22(name) {
  return /\bD\s*22\b/i.test(name) || /^D\s*22$/i.test(name.trim());
}

async function main() {
  const previous = await prisma.buyer.findMany({
    where: {
      OR: [
        { name: { contains: "D22" } },
        { name: { contains: "D 22" } },
      ],
    },
    select: { id: true, name: true, provider: true, configs: { select: { id: true, name: true, provider: true } } },
  });

  const removed = [];
  for (const buyer of previous) {
    if (!isOldD22(buyer.name)) continue;
    for (const config of buyer.configs) {
      if (config.provider !== "trackdrive" && config.provider !== "callgrid") continue;
      await prisma.rtbConfig.delete({ where: { id: config.id } });
      removed.push(config.name);
    }
    await prisma.buyer.update({
      where: { id: buyer.id },
      data: { status: "INACTIVE" },
    });
  }

  const added = [];
  for (const offer of OFFERS) {
    const campaign = await prisma.campaign.findFirst({
      where: { name: offer.campaignName },
      select: { id: true },
    });
    const buyerData = {
      company: offer.company,
      provider: "callgrid",
      priority: 1,
      weight: 100,
      status: "ACTIVE",
      notes: "Nationwide. Direct phone bid.",
    };
    let buyer = await prisma.buyer.findFirst({ where: { name: offer.name } });
    buyer = buyer
      ? await prisma.buyer.update({ where: { id: buyer.id }, data: buyerData })
      : await prisma.buyer.create({ data: { name: offer.name, ...buyerData } });

    const data = {
      buyerId: buyer.id,
      campaignId: campaign?.id ?? null,
      provider: "callgrid",
      method: "GET",
      mode: "rtb",
      status: "ENABLED",
      baseUrl: `https://bid.callgrid.com/api/bid/${offer.gridId}`,
      apiKey: "",
      params: [
        { key: "CallerId", value: "{caller_number}" },
        { key: "InboundStateCode", value: "{caller_state}" },
        { key: "InboundZipCode", value: "{caller_zip}" },
      ],
      staticParams: {},
      headers: {},
      extra: {
        sourceId: offer.gridId,
        integration: "direct-22",
      },
    };
    const existing = await prisma.rtbConfig.findFirst({ where: { buyerId: buyer.id, name: offer.name } });
    const config = existing
      ? await prisma.rtbConfig.update({ where: { id: existing.id }, data })
      : await prisma.rtbConfig.create({ data: { name: offer.name, ...data } });
    added.push({ name: offer.name, buyerId: buyer.id, configId: config.id, campaignId: campaign?.id ?? null });
  }

  console.log(JSON.stringify({ removed, added }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
