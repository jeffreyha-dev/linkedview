import fs from "node:fs";
import path from "node:path";

const workspaceRoot = process.cwd();
const exportDirName = process.argv[2] || "Complete_LinkedInDataExport_03-26-2026";
const exportDir = path.resolve(workspaceRoot, exportDirName);
const dashboardDir = path.resolve(workspaceRoot, "dashboard");
const outputJsonPath = path.join(dashboardDir, "analysis.json");
const outputJsPath = path.join(dashboardDir, "data.js");

const COMPANY_STOPWORDS = new Set([
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "ltd",
  "limited",
  "llc",
  "plc",
  "pte",
  "pty",
  "company",
  "co",
  "group",
  "holdings",
  "technology",
  "technologies",
  "software",
  "services",
  "service",
  "solutions",
  "solution",
]);

const KEYWORD_STOPWORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "into",
  "from",
  "your",
  "this",
  "that",
  "role",
  "manager",
  "senior",
  "lead",
  "head",
  "director",
  "apac",
  "asia",
  "enterprise",
  "global",
  "customer",
  "success",
  "account",
  "jobs",
  "job",
  "view",
  "linkedin",
]);

const COMPANY_ALIASES = [
  { test: /amazon web services|\baws\b/i, canonical: "Amazon Web Services" },
  { test: /google cloud|\bgoogle\b/i, canonical: "Google" },
  { test: /hewlett[\s-]*packard enterprise|\bhpe\b/i, canonical: "Hewlett Packard Enterprise" },
  { test: /\bhp\b|hewlett[\s-]*packard singapore/i, canonical: "HP" },
  { test: /liveperson/i, canonical: "LivePerson" },
  { test: /mongodb/i, canonical: "MongoDB" },
  { test: /cloudflare/i, canonical: "Cloudflare" },
  { test: /datadog/i, canonical: "Datadog" },
  { test: /hashicorp/i, canonical: "HashiCorp" },
  { test: /servicenow/i, canonical: "ServiceNow" },
  { test: /openai/i, canonical: "OpenAI" },
  { test: /microsoft/i, canonical: "Microsoft" },
  { test: /sprinklr/i, canonical: "Sprinklr" },
  { test: /zendesk/i, canonical: "Zendesk" },
  { test: /cohesity/i, canonical: "Cohesity" },
  { test: /dataiku/i, canonical: "Dataiku" },
  { test: /elastic/i, canonical: "Elastic" },
  { test: /grafana/i, canonical: "Grafana Labs" },
  { test: /red hat/i, canonical: "Red Hat" },
  { test: /notion/i, canonical: "Notion" },
  { test: /neo4j/i, canonical: "Neo4j" },
  { test: /autodesk/i, canonical: "Autodesk" },
  { test: /glean/i, canonical: "Glean" },
  { test: /illumio/i, canonical: "Illumio" },
  { test: /armis/i, canonical: "Armis" },
  { test: /sinch/i, canonical: "Sinch" },
  { test: /bitdefender/i, canonical: "Bitdefender" },
  { test: /cloud adoption program/i, canonical: "Cloud Adoption Program" },
];

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }

    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    if (char !== "\r") {
      cell += char;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function readCsvRows(relativePath) {
  const absolutePath = path.join(exportDir, relativePath);
  return parseCsv(fs.readFileSync(absolutePath, "utf8"));
}

function readCsvRecords(relativePath, requiredHeaders) {
  const rows = readCsvRows(relativePath);
  const headerIndex = rows.findIndex((row) =>
    requiredHeaders.every((header) => row.includes(header)),
  );

  if (headerIndex === -1) {
    throw new Error(`Could not find headers for ${relativePath}`);
  }

  const headers = rows[headerIndex];
  return rows.slice(headerIndex + 1).filter((row) => row.some((value) => value && value.trim())).map((row) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = (row[index] || "").trim();
    });
    return record;
  });
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function normalizeWhitespace(value) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function normalizePersonName(first, last) {
  return normalizeWhitespace(`${first || ""} ${last || ""}`.trim()).toLowerCase();
}

function normalizeDate(value) {
  if (!value) {
    return null;
  }

  const direct = new Date(value);
  if (!Number.isNaN(direct.getTime())) {
    return direct.toISOString();
  }

  const dayMonthYear = value.match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/);
  if (dayMonthYear) {
    const parsed = new Date(`${dayMonthYear[1]} ${dayMonthYear[2]} ${dayMonthYear[3]} UTC`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  return null;
}

function formatMonth(dateIso) {
  if (!dateIso) {
    return "Unknown";
  }
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(dateIso));
}

function titleCase(value) {
  return normalizeWhitespace(value)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase())
    .join(" ");
}

function extractCompanyTokens(name) {
  return normalizeWhitespace(name)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !COMPANY_STOPWORDS.has(token));
}

function canonicalizeCompany(name) {
  const normalized = normalizeWhitespace(name);
  if (!normalized) {
    return "";
  }

  const alias = COMPANY_ALIASES.find((entry) => entry.test.test(normalized));
  if (alias) {
    return alias.canonical;
  }

  const tokens = extractCompanyTokens(normalized);
  if (!tokens.length) {
    return titleCase(normalized);
  }

  return titleCase(tokens.join(" "));
}

function companyMatch(a, b) {
  const companyA = canonicalizeCompany(a);
  const companyB = canonicalizeCompany(b);
  if (!companyA || !companyB) {
    return false;
  }
  if (companyA === companyB) {
    return true;
  }

  const tokensA = new Set(extractCompanyTokens(companyA));
  const tokensB = new Set(extractCompanyTokens(companyB));
  if (!tokensA.size || !tokensB.size) {
    return false;
  }

  const smaller = tokensA.size <= tokensB.size ? tokensA : tokensB;
  const larger = smaller === tokensA ? tokensB : tokensA;
  let overlap = 0;
  for (const token of smaller) {
    if (larger.has(token)) {
      overlap += 1;
    }
  }

  return overlap === smaller.size;
}

function roleFamily(title) {
  const value = (title || "").toLowerCase();
  if (!value) {
    return "Unknown";
  }
  if (/(customer success|csm|client success|account management|onboarding|adoption|renewal)/.test(value)) {
    return "Customer Success";
  }
  if (/(recruit|talent|headhunt|executive search|people partner|staffing)/.test(value)) {
    return "Recruiting";
  }
  if (/(founder|chief|vp|vice president|president|gm|general manager|head|director|principal)/.test(value)) {
    return "Leadership";
  }
  if (/(sales|account executive|business development|alliances|channel|partner)/.test(value)) {
    return "Sales";
  }
  if (/(product|program|project)/.test(value)) {
    return "Product / Program";
  }
  if (/(engineer|developer|architect|devops|platform|sre|cto|technical)/.test(value)) {
    return "Engineering";
  }
  if (/(marketing|brand|growth|communications|community)/.test(value)) {
    return "Marketing";
  }
  if (/(consult|advisor|advisory|solution|success architect)/.test(value)) {
    return "Consulting";
  }
  if (/(support|operations|service delivery|service manager|delivery)/.test(value)) {
    return "Operations";
  }
  return "Other";
}

function recruiterLike(connection) {
  const combined = `${connection.company} ${connection.title}`.toLowerCase();
  return /(recruit|talent|headhunt|executive search|staffing|people partner)/.test(combined);
}

function leadershipLike(connection) {
  return /(founder|chief|vp|vice president|president|gm|general manager|head|director)/i.test(connection.title || "");
}

function customerSuccessLike(connection) {
  return /(customer success|client success|account management|renewal|adoption|onboarding)/i.test(connection.title || "");
}

function parseQuestionAnswers(rawValue) {
  if (!rawValue) {
    return [];
  }
  return rawValue
    .split("|")
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean);
}

function scoreRecency(dateIso) {
  if (!dateIso) {
    return 0;
  }
  const ageMs = Date.now() - new Date(dateIso).getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  if (ageDays <= 180) {
    return 2.5;
  }
  if (ageDays <= 365) {
    return 1.5;
  }
  if (ageDays <= 730) {
    return 0.75;
  }
  return 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function topKeywords(values, limit = 12) {
  const counts = new Map();

  values.forEach((value) => {
    normalizeWhitespace(value)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 2 && !KEYWORD_STOPWORDS.has(token))
      .forEach((token) => {
        counts.set(token, (counts.get(token) || 0) + 1);
      });
  });

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([keyword, count]) => ({ keyword, count }));
}

function buildLayout(nodes, links) {
  const connectedByNode = new Map();
  nodes.forEach((node) => {
    connectedByNode.set(node.id, []);
  });

  links.forEach((link) => {
    connectedByNode.get(link.source)?.push(link.target);
    connectedByNode.get(link.target)?.push(link.source);
  });

  const communityAngles = new Map();
  let communityIndex = 0;
  const communityCount = nodes.filter((node) => node.type === "community").length || 1;

  nodes.forEach((node) => {
    if (node.type === "community") {
      const angle = (Math.PI * 2 * communityIndex) / communityCount;
      communityAngles.set(node.id, angle);
      node.x = Math.cos(angle) * 220;
      node.y = Math.sin(angle) * 220;
      communityIndex += 1;
      return;
    }

    if (node.type === "self") {
      node.x = 0;
      node.y = 0;
      return;
    }

    if (node.type === "target") {
      const angle = ((Math.PI * 2) / Math.max(1, nodes.filter((item) => item.type === "target").length)) * communityIndex;
      node.x = Math.cos(angle) * 360;
      node.y = Math.sin(angle) * 360;
      communityIndex += 1;
      return;
    }

    const primaryCommunity = node.communityId && communityAngles.has(node.communityId) ? communityAngles.get(node.communityId) : 0;
    const radius = 110 + ((node.size || 8) * 6);
    const randomJitter = (Number.parseInt(node.id.replace(/\D/g, "").slice(-3) || "1", 10) % 24) / 24;
    node.x = Math.cos(primaryCommunity + randomJitter) * radius;
    node.y = Math.sin(primaryCommunity + randomJitter) * radius;
  });

  const lookup = new Map(nodes.map((node) => [node.id, node]));

  for (let iteration = 0; iteration < 180; iteration += 1) {
    for (let index = 0; index < nodes.length; index += 1) {
      const nodeA = nodes[index];
      for (let j = index + 1; j < nodes.length; j += 1) {
        const nodeB = nodes[j];
        let dx = nodeA.x - nodeB.x;
        let dy = nodeA.y - nodeB.y;
        let distance = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const repel = 1800 / (distance * distance);
        dx /= distance;
        dy /= distance;
        nodeA.x += dx * repel;
        nodeA.y += dy * repel;
        nodeB.x -= dx * repel;
        nodeB.y -= dy * repel;
      }
    }

    links.forEach((link) => {
      const source = lookup.get(link.source);
      const target = lookup.get(link.target);
      if (!source || !target) {
        return;
      }
      let dx = target.x - source.x;
      let dy = target.y - source.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const ideal = link.kind === "membership" ? 90 : link.kind === "target-route" ? 120 : 160;
      const pull = (distance - ideal) * 0.012;
      dx /= distance;
      dy /= distance;
      source.x += dx * pull;
      source.y += dy * pull;
      target.x -= dx * pull;
      target.y -= dy * pull;
    });

    nodes.forEach((node) => {
      if (node.type === "self") {
        node.x *= 0.7;
        node.y *= 0.7;
      }
    });
  }

  return nodes.map((node) => ({
    ...node,
    x: Math.round(node.x * 100) / 100,
    y: Math.round(node.y * 100) / 100,
  }));
}

const profileRecords = readCsvRecords("Profile.csv", ["First Name", "Last Name", "Headline", "Industry", "Geo Location"]);
const profile = profileRecords[0] || {};

const positions = readCsvRecords("Positions.csv", ["Company Name", "Title", "Started On", "Finished On"]).map((position) => ({
  company: normalizeWhitespace(position["Company Name"]),
  canonicalCompany: canonicalizeCompany(position["Company Name"]),
  title: normalizeWhitespace(position.Title),
  startedOn: position["Started On"],
  finishedOn: position["Finished On"],
  location: normalizeWhitespace(position.Location),
  description: normalizeWhitespace(position.Description),
}));

const pastCompanies = [...new Set(positions.map((position) => position.canonicalCompany).filter(Boolean))];

const connectionsRaw = readCsvRecords("Connections.csv", ["First Name", "Last Name", "URL", "Company", "Position", "Connected On"]);
const messagesRaw = readCsvRecords("messages.csv", [
  "CONVERSATION ID",
  "FROM",
  "SENDER PROFILE URL",
  "TO",
  "RECIPIENT PROFILE URLS",
  "DATE",
  "CONTENT",
]);
const invitationsRaw = readCsvRecords("Invitations.csv", [
  "From",
  "To",
  "Sent At",
  "Direction",
  "inviterProfileUrl",
  "inviteeProfileUrl",
]);
const companyFollows = readCsvRecords("Company Follows.csv", ["Organization", "Followed On"]);
const jobApplications = readCsvRecords("Jobs/Job Applications.csv", [
  "Application Date",
  "Company Name",
  "Job Title",
  "Question And Answers",
]);
const savedJobs = readCsvRecords("Jobs/Saved Jobs.csv", ["Saved Date", "Job Title", "Company Name"]);
const searchQueries = readCsvRecords("SearchQueries.csv", ["Time", "Search Query"]);

const selfName = normalizePersonName(profile["First Name"], profile["Last Name"]);
const selfProfileUrl =
  invitationsRaw.find((record) => normalizePersonName(record.From.split(" ")[0], record.From.split(" ").slice(1).join(" ")) === selfName)?.inviterProfileUrl ||
  invitationsRaw.find((record) => normalizePersonName(record.To.split(" ")[0], record.To.split(" ").slice(1).join(" ")) === selfName)?.inviteeProfileUrl ||
  "";

const connectionByUrl = new Map();
const connectionByName = new Map();

const connections = connectionsRaw.map((record, index) => {
  const name = normalizeWhitespace(`${record["First Name"]} ${record["Last Name"]}`);
  const company = normalizeWhitespace(record.Company);
  const canonicalCompany = canonicalizeCompany(company);
  const connection = {
    id: `c-${index + 1}`,
    name,
    nameKey: normalizePersonName(record["First Name"], record["Last Name"]),
    url: record.URL,
    email: record["Email Address"],
    company,
    canonicalCompany,
    title: normalizeWhitespace(record.Position),
    connectedOn: normalizeDate(record["Connected On"]),
    connectedOnLabel: record["Connected On"],
    roleFamily: roleFamily(record.Position),
    messageCount: 0,
    messageCountLast365Days: 0,
    lastMessageDate: null,
    outgoingInvites: 0,
    incomingInvites: 0,
    recruiterLike: false,
    leadershipLike: false,
    customerSuccessLike: false,
    tieStrength: 0,
    tieLabel: "Cold",
    targetCompanies: [],
  };

  if (connection.url) {
    connectionByUrl.set(connection.url, connection);
  }
  if (connection.nameKey) {
    connectionByName.set(connection.nameKey, connection);
  }

  return connection;
});

messagesRaw.forEach((message) => {
  const dateIso = normalizeDate(message.DATE);
  const senderUrl = message["SENDER PROFILE URL"];
  const recipientUrls = (message["RECIPIENT PROFILE URLS"] || "").split(",").map((value) => value.trim()).filter(Boolean);
  const senderNameKey = normalizeWhitespace(message.FROM).toLowerCase();
  const recipientNameKey = normalizeWhitespace(message.TO).toLowerCase();

  const candidateUrls = [];
  if (senderUrl && senderUrl !== selfProfileUrl) {
    candidateUrls.push(senderUrl);
  }
  recipientUrls.forEach((url) => {
    if (url && url !== selfProfileUrl) {
      candidateUrls.push(url);
    }
  });

  let connection = candidateUrls.map((url) => connectionByUrl.get(url)).find(Boolean);
  if (!connection) {
    connection = senderNameKey !== selfName ? connectionByName.get(senderNameKey) : connectionByName.get(recipientNameKey);
  }

  if (!connection) {
    return;
  }

  connection.messageCount += 1;
  if (dateIso && (!connection.lastMessageDate || dateIso > connection.lastMessageDate)) {
    connection.lastMessageDate = dateIso;
  }
  if (dateIso && Date.now() - new Date(dateIso).getTime() <= 365 * 24 * 60 * 60 * 1000) {
    connection.messageCountLast365Days += 1;
  }
});

invitationsRaw.forEach((invite) => {
  const inviterUrl = invite.inviterProfileUrl;
  const inviteeUrl = invite.inviteeProfileUrl;
  let connection = null;
  if (invite.Direction === "OUTGOING") {
    connection = connectionByUrl.get(inviteeUrl) || connectionByName.get(normalizeWhitespace(invite.To).toLowerCase());
  } else {
    connection = connectionByUrl.get(inviterUrl) || connectionByName.get(normalizeWhitespace(invite.From).toLowerCase());
  }
  if (!connection) {
    return;
  }
  if (invite.Direction === "OUTGOING") {
    connection.outgoingInvites += 1;
  } else {
    connection.incomingInvites += 1;
  }
});

connections.forEach((connection) => {
  connection.recruiterLike = recruiterLike(connection);
  connection.leadershipLike = leadershipLike(connection);
  connection.customerSuccessLike = customerSuccessLike(connection);

  const score =
    Math.log1p(connection.messageCount) * 3.25 +
    Math.log1p(connection.messageCountLast365Days) * 2.5 +
    scoreRecency(connection.lastMessageDate) +
    scoreRecency(connection.connectedOn) * 0.7 +
    (connection.outgoingInvites + connection.incomingInvites > 0 ? 0.8 : 0) +
    (pastCompanies.includes(connection.canonicalCompany) ? 1.2 : 0) +
    (connection.recruiterLike ? 0.75 : 0) +
    (connection.leadershipLike ? 0.5 : 0);

  connection.tieStrength = Math.round(score * 10) / 10;
  connection.tieLabel = score >= 10 ? "Very warm" : score >= 6 ? "Warm" : score >= 3 ? "Reachable" : "Cold";
});

const companyCounts = new Map();
connections.forEach((connection) => {
  if (!connection.canonicalCompany) {
    return;
  }
  companyCounts.set(connection.canonicalCompany, (companyCounts.get(connection.canonicalCompany) || 0) + 1);
});

const communityByCompany = new Map();
const sortedCommunities = [...companyCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
sortedCommunities.forEach(([company], index) => {
  if (index < 10 || companyCounts.get(company) >= 3) {
    communityByCompany.set(company, company);
  }
});

const communityStats = new Map();
connections.forEach((connection) => {
  const community = communityByCompany.get(connection.canonicalCompany) || connection.roleFamily;
  connection.community = community;
  if (!communityStats.has(community)) {
    communityStats.set(community, {
      id: `community-${slugify(community)}`,
      name: community,
      count: 0,
      avgTieStrength: 0,
      roleFamilies: new Map(),
      targetOverlapCount: 0,
    });
  }
  const stat = communityStats.get(community);
  stat.count += 1;
  stat.avgTieStrength += connection.tieStrength;
  stat.roleFamilies.set(connection.roleFamily, (stat.roleFamilies.get(connection.roleFamily) || 0) + 1);
});

const roleFamilyCounts = new Map();
connections.forEach((connection) => {
  roleFamilyCounts.set(connection.roleFamily, (roleFamilyCounts.get(connection.roleFamily) || 0) + 1);
});

const targetMap = new Map();

function ensureTarget(companyName) {
  const canonicalCompany = canonicalizeCompany(companyName);
  if (!canonicalCompany) {
    return null;
  }
  if (!targetMap.has(canonicalCompany)) {
    targetMap.set(canonicalCompany, {
      id: `target-${slugify(canonicalCompany)}`,
      company: canonicalCompany,
      originalNames: new Set(),
      signals: {
        follows: 0,
        applications: 0,
        savedJobs: 0,
      },
      latestSignalDate: null,
      jobTitles: [],
      questionAnswers: [],
      directConnections: [],
      recruiterConnections: [],
      score: 0,
      routeStrength: 0,
      status: "cold",
    });
  }
  return targetMap.get(canonicalCompany);
}

companyFollows.forEach((record) => {
  const target = ensureTarget(record.Organization);
  if (!target) {
    return;
  }
  target.originalNames.add(normalizeWhitespace(record.Organization));
  target.signals.follows += 1;
  const dateIso = normalizeDate(record["Followed On"]);
  if (dateIso && (!target.latestSignalDate || dateIso > target.latestSignalDate)) {
    target.latestSignalDate = dateIso;
  }
});

jobApplications.forEach((record) => {
  const target = ensureTarget(record["Company Name"]);
  if (!target) {
    return;
  }
  target.originalNames.add(normalizeWhitespace(record["Company Name"]));
  target.signals.applications += 1;
  target.jobTitles.push(normalizeWhitespace(record["Job Title"]));
  target.questionAnswers.push(...parseQuestionAnswers(record["Question And Answers"]).slice(0, 10));
  const dateIso = normalizeDate(record["Application Date"]);
  if (dateIso && (!target.latestSignalDate || dateIso > target.latestSignalDate)) {
    target.latestSignalDate = dateIso;
  }
});

savedJobs.forEach((record) => {
  const target = ensureTarget(record["Company Name"]);
  if (!target) {
    return;
  }
  target.originalNames.add(normalizeWhitespace(record["Company Name"]));
  target.signals.savedJobs += 1;
  target.jobTitles.push(normalizeWhitespace(record["Job Title"]));
  const dateIso = normalizeDate(record["Saved Date"]);
  if (dateIso && (!target.latestSignalDate || dateIso > target.latestSignalDate)) {
    target.latestSignalDate = dateIso;
  }
});

const recruiterConnections = connections.filter((connection) => connection.recruiterLike).sort((a, b) => b.tieStrength - a.tieStrength);

for (const target of targetMap.values()) {
  target.directConnections = connections
    .filter((connection) => companyMatch(connection.canonicalCompany, target.company))
    .sort((a, b) => b.tieStrength - a.tieStrength);

  target.directConnections.forEach((connection) => {
    connection.targetCompanies.push(target.company);
  });

  target.recruiterConnections = recruiterConnections.slice(0, 4);

  const intentScore =
    target.signals.follows * 2 +
    target.signals.savedJobs * 3 +
    target.signals.applications * 5 +
    scoreRecency(target.latestSignalDate);

  const topRoute = target.directConnections[0];
  const routeStrength =
    (topRoute ? topRoute.tieStrength : 0) +
    clamp(Math.sqrt(target.directConnections.length) * 1.6, 0, 6) +
    (topRoute?.leadershipLike ? 2 : 0) +
    (topRoute?.recruiterLike ? 3 : 0) +
    (topRoute?.customerSuccessLike ? 1.2 : 0);

  target.score = Math.round(intentScore * 10) / 10;
  target.routeStrength = Math.round(routeStrength * 10) / 10;
  target.status = target.directConnections.length
    ? routeStrength >= 10
      ? "warm"
      : "reachable"
    : "cold";
}

const targets = [...targetMap.values()]
  .sort((a, b) => {
    const priorityA = a.score + a.routeStrength;
    const priorityB = b.score + b.routeStrength;
    return priorityB - priorityA || a.company.localeCompare(b.company);
  })
  .map((target) => ({
    ...target,
    originalNames: [...target.originalNames],
    jobTitles: [...new Set(target.jobTitles)].slice(0, 6),
    questionAnswers: [...new Set(target.questionAnswers)].slice(0, 6),
    directConnections: target.directConnections.map((connection) => ({
      id: connection.id,
      name: connection.name,
      company: connection.company,
      title: connection.title,
      tieStrength: connection.tieStrength,
      tieLabel: connection.tieLabel,
      recruiterLike: connection.recruiterLike,
      leadershipLike: connection.leadershipLike,
      customerSuccessLike: connection.customerSuccessLike,
      url: connection.url,
    })),
    recruiterConnections: target.recruiterConnections.map((connection) => ({
      id: connection.id,
      name: connection.name,
      company: connection.company,
      title: connection.title,
      tieStrength: connection.tieStrength,
      tieLabel: connection.tieLabel,
      url: connection.url,
    })),
  }));

targets.forEach((target) => {
  target.directConnections.forEach((connection) => {
    const community = connections.find((item) => item.id === connection.id)?.community;
    const stat = community && communityStats.get(community);
    if (stat) {
      stat.targetOverlapCount += 1;
    }
  });
});

const sortedCommunityStats = [...communityStats.values()]
  .map((stat) => ({
    ...stat,
    avgTieStrength: Math.round((stat.avgTieStrength / stat.count) * 10) / 10,
    topRoleFamily: [...stat.roleFamilies.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || "Other",
  }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

const topCommunityCount = sortedCommunityStats.slice(0, 5).reduce((sum, stat) => sum + stat.count, 0);
const directTargetCoverage = targets.filter((target) => target.directConnections.length > 0).length;
const warmTargetCoverage = targets.filter((target) => target.status === "warm").length;
const dormantDirectRoutes = targets
  .flatMap((target) => target.directConnections.map((connection) => ({ target: target.company, ...connection })))
  .filter((route) => route.tieStrength < 4)
  .slice(0, 12);

const topSearchTerms = topKeywords(searchQueries.slice(0, 10000).map((record) => record["Search Query"]), 12);
const topJobTitleKeywords = topKeywords([
  ...jobApplications.map((record) => record["Job Title"]),
  ...savedJobs.map((record) => record["Job Title"]),
], 12);

const roleIntentKeywords = [...new Map([...topSearchTerms, ...topJobTitleKeywords].map((item) => [item.keyword, item])).values()]
  .sort((a, b) => b.count - a.count || a.keyword.localeCompare(b.keyword))
  .slice(0, 10);

const focusGaps = targets
  .filter((target) => target.status === "cold")
  .slice(0, 12)
  .map((target) => ({
    company: target.company,
    score: target.score,
    why: [
      target.signals.applications > 0 ? `${target.signals.applications} application${target.signals.applications > 1 ? "s" : ""}` : null,
      target.signals.savedJobs > 0 ? `${target.signals.savedJobs} saved job${target.signals.savedJobs > 1 ? "s" : ""}` : null,
      target.signals.follows > 0 ? `${target.signals.follows} follow` : null,
    ]
      .filter(Boolean)
      .join(" + "),
  }));

const graphNodes = [];
const graphLinks = [];

graphNodes.push({
  id: "self",
  label: normalizeWhitespace(`${profile["First Name"]} ${profile["Last Name"]}`),
  type: "self",
  size: 18,
  company: canonicalizeCompany(positions[0]?.company || ""),
  title: normalizeWhitespace(profile.Headline),
});

sortedCommunityStats.slice(0, 14).forEach((community) => {
  graphNodes.push({
    id: community.id,
    label: community.name,
    type: "community",
    size: clamp(8 + community.count / 4, 8, 20),
    count: community.count,
    community: community.name,
  });
});

const graphCommunityIds = new Set(graphNodes.filter((node) => node.type === "community").map((node) => node.id));

connections.forEach((connection) => {
  const community = sortedCommunityStats.find((item) => item.name === connection.community);
  const communityId = community?.id && graphCommunityIds.has(community.id) ? community.id : sortedCommunityStats[0]?.id;
  graphNodes.push({
    id: connection.id,
    label: connection.name,
    type: "connection",
    size: clamp(5 + connection.tieStrength / 2.5, 5, 13),
    company: connection.company,
    title: connection.title,
    tieStrength: connection.tieStrength,
    tieLabel: connection.tieLabel,
    community: connection.community,
    communityId,
    isRecruiter: connection.recruiterLike,
    isLeader: connection.leadershipLike,
    isTargetRoute: connection.targetCompanies.length > 0,
    targetCompanies: connection.targetCompanies,
    url: connection.url,
  });
  graphLinks.push({
    source: "self",
    target: connection.id,
    kind: "connection",
    weight: clamp(connection.tieStrength / 4, 0.6, 4),
  });
  if (communityId) {
    graphLinks.push({
      source: connection.id,
      target: communityId,
      kind: "membership",
      weight: 1,
    });
  }
});

targets.slice(0, 20).forEach((target) => {
  graphNodes.push({
    id: target.id,
    label: target.company,
    type: "target",
    size: clamp(7 + target.score / 2, 7, 16),
    status: target.status,
    signalScore: target.score,
    routeStrength: target.routeStrength,
    directConnectionCount: target.directConnections.length,
  });
  if (target.directConnections.length) {
    target.directConnections.slice(0, 6).forEach((connection) => {
      graphLinks.push({
        source: connection.id,
        target: target.id,
        kind: "target-route",
        weight: clamp(connection.tieStrength / 3, 0.8, 4),
      });
    });
  }
});

const graph = {
  nodes: buildLayout(graphNodes, graphLinks),
  links: graphLinks,
};

const analysis = {
  generatedAt: new Date().toISOString(),
  exportFolder: exportDirName,
  profile: {
    name: normalizeWhitespace(`${profile["First Name"]} ${profile["Last Name"]}`),
    headline: normalizeWhitespace(profile.Headline),
    industry: normalizeWhitespace(profile.Industry),
    location: normalizeWhitespace(profile["Geo Location"]),
    summary: normalizeWhitespace(profile.Summary),
  },
  summary: {
    totalConnections: connections.length,
    connectionsWithMessages: connections.filter((connection) => connection.messageCount > 0).length,
    totalMessages: connections.reduce((sum, connection) => sum + connection.messageCount, 0),
    totalTargets: targets.length,
    directTargetCoverage,
    warmTargetCoverage,
    recruiterConnections: recruiterConnections.length,
    communityCoverage: sortedCommunityStats.length,
    topFiveCommunityShare: Math.round((topCommunityCount / Math.max(1, connections.length)) * 1000) / 10,
  },
  positions,
  roleIntentKeywords,
  topSearchTerms,
  topJobTitleKeywords,
  roleFamilyBreakdown: [...roleFamilyCounts.entries()]
    .map(([family, count]) => ({ family, count }))
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family)),
  communities: sortedCommunityStats,
  bridgingCapital: {
    strengths: [
      `${directTargetCoverage} of ${targets.length} target companies already have a first-degree connection.`,
      `${recruiterConnections.length} connections look recruiter-like or executive-search adjacent.`,
      `${Math.round((connections.filter((connection) => connection.messageCount > 0).length / Math.max(1, connections.length)) * 1000) / 10}% of the network has message history in the export.`,
    ],
    gaps: [
      `${targets.length - directTargetCoverage} target companies show interest signals but no direct first-degree path.`,
      `${dormantDirectRoutes.length} direct routes look dormant, which suggests warm-but-unused paths.`,
      `Top 5 communities account for ${Math.round((topCommunityCount / Math.max(1, connections.length)) * 1000) / 10}% of the visible network.`,
    ],
    focusGaps,
    dormantDirectRoutes,
  },
  strongestConnections: connections
    .slice()
    .sort((a, b) => b.tieStrength - a.tieStrength || a.name.localeCompare(b.name))
    .slice(0, 20)
    .map((connection) => ({
      id: connection.id,
      name: connection.name,
      company: connection.company,
      title: connection.title,
      tieStrength: connection.tieStrength,
      tieLabel: connection.tieLabel,
      messageCount: connection.messageCount,
      lastMessageDate: connection.lastMessageDate,
      recruiterLike: connection.recruiterLike,
      url: connection.url,
    })),
  recruiterConnections: recruiterConnections.slice(0, 15).map((connection) => ({
    id: connection.id,
    name: connection.name,
    company: connection.company,
    title: connection.title,
    tieStrength: connection.tieStrength,
    tieLabel: connection.tieLabel,
    url: connection.url,
  })),
  targets,
  graph,
  notes: {
    methodology: [
      "Target companies come from company follows, saved jobs, and job applications in the export.",
      "Tie strength is inferred from LinkedIn message history, invite activity, recency, recruiter/leadership indicators, and overlap with your employer history.",
      "A side door is considered warm when you already know someone at the target company and that route also has non-trivial tie strength.",
      "Cold gaps mean the export shows intent toward a company but no direct first-degree connection in the current data.",
    ],
    caveats: [
      "LinkedIn exports only include first-degree connections and whatever metadata the connection exposes.",
      "Messages are matched primarily by profile URL and secondarily by exact name, so a few ties may be understated.",
      "There is no second-degree graph in the export, so missing side doors may still exist on LinkedIn but not in this dataset.",
    ],
  },
};

ensureDir(dashboardDir);
fs.writeFileSync(outputJsonPath, `${JSON.stringify(analysis, null, 2)}\n`);
fs.writeFileSync(outputJsPath, `window.LINKEDIN_ANALYSIS = ${JSON.stringify(analysis, null, 2)};\n`);

console.log(`Wrote ${path.relative(workspaceRoot, outputJsonPath)}`);
console.log(`Wrote ${path.relative(workspaceRoot, outputJsPath)}`);
