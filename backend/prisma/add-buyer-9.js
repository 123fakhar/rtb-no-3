const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const NAME = "Buyer 9";
const CONFIG_NAME = "Buyer 9 Auto Insurance";
const RTB_ID = "6523d6372cf3474896d15c4925dd9675";
const STATES = [
  "AL", "AK", "AZ", "AR", "CO", "CT", "DE", "FL", "HI", "ID",
  "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MI", "MN",
  "MS", "MO", "MT", "NE", "NH", "NC", "ND", "OH", "OK", "OR",
  "PA", "RI", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV",
  "WI", "WY",
];

async function main() {
  const campaign = await prisma.campaign.findFirst({
    where: { name: "Auto Insurance" },
    select: { id: true },
  });
  const buyerData = {
    company: "Auto Insurance",
    provider: "ringba",
    priority: 1,
    weight: 100,
    status: "ACTIVE",
    notes: "AUTO inbound. Ringba. Cap 15 billables/day. Mon-Fri 5am-5pm PT, Sat-Sun 8am-5pm PT. Selected states. Currently insured, valid license, no tickets or accidents in the last 3 years. Pay terms biweekly net 15.",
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
      { key: "currentlyInsured", value: "Yes" },
      { key: "licenseStatus", value: "Valid" },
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
      dailyBillableCap: 15,
      states: STATES,
      hours: {
        timezone: "America/Los_Angeles",
        label: "Mon-Fri 5am-5pm PT, Sat-Sun 8am-5pm PT",
        windows: [
          { days: [1, 2, 3, 4, 5], start: "05:00", end: "17:00" },
          { days: [0, 6], start: "08:00", end: "17:00" },
        ],
      },
    },
  };
  const existing = await prisma.rtbConfig.findFirst({ where: { buyerId: buyer.id, name: CONFIG_NAME } });
  const config = existing
    ? await prisma.rtbConfig.update({ where: { id: existing.id }, data })
    : await prisma.rtbConfig.create({ data: { name: CONFIG_NAME, ...data } });
  console.log(JSON.stringify({ buyerId: buyer.id, configId: config.id, campaignId: campaign?.id ?? null, buyer: NAME }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
