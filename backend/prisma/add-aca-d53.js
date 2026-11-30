const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const NAME = "ACA D53";
const PING_URL = "https://amrican-leads-network.trackdrive.com/api/v1/inbound_webhooks/ping/23408923";
const POST_URL = "https://amrican-leads-network.trackdrive.com/api/v1/inbound_webhooks/post/23408923";

async function main() {
  const campaign = await prisma.campaign.findFirst({ where: { name: "ACA" }, select: { id: true } });
  const buyerData = {
    company: "American Leads Network",
    provider: "trackdrive",
    priority: 53,
    weight: 100,
    status: "ACTIVE",
    notes: "ACA availability ping. Transfer number comes back on the post.",
  };
  let buyer = await prisma.buyer.findFirst({ where: { name: NAME } });
  buyer = buyer
    ? await prisma.buyer.update({ where: { id: buyer.id }, data: buyerData })
    : await prisma.buyer.create({ data: { name: NAME, ...buyerData } });

  const data = {
    buyerId: buyer.id,
    campaignId: campaign?.id ?? null,
    provider: "trackdrive",
    method: "GET",
    mode: "RTB",
    status: "ENABLED",
    baseUrl: PING_URL,
    apiKey: "",
    params: [
      { key: "caller_id", value: "{caller_id}" },
      { key: "zip", value: "{caller_zip}" },
      { key: "state", value: "{caller_state}" },
    ],
    staticParams: {
      trackdrive_number: "+12242523616",
      traffic_source_id: "2691",
    },
    headers: {},
    extra: {
      trafficSourceId: "2691",
      postEndpoint: POST_URL,
      postedTrackdriveNumber: "+12242523616",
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
