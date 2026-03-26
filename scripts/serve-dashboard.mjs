import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, "..");
const dashboardDir = path.join(workspaceRoot, "dashboard");
const generatorPath = path.join(__dirname, "generate-linkedin-dashboard.mjs");
const host = "127.0.0.1";
const port = Number(process.env.PORT || 4311);

const REQUIRED_EXPORT_FILES = ["Profile.csv", "Connections.csv", "Positions.csv"];
const analysisPath = path.join(dashboardDir, "analysis.json");
const dataJsPath = path.join(dashboardDir, "data.js");

function createEmptyAnalysis() {
  return {
    generatedAt: new Date().toISOString(),
    exportFolder: "",
    profile: {
      name: "No data loaded",
      headline: "",
      industry: "",
      location: "",
      summary: "",
    },
    summary: {
      totalConnections: 0,
      connectionsWithMessages: 0,
      totalMessages: 0,
      totalTargets: 0,
      directTargetCoverage: 0,
      warmTargetCoverage: 0,
      recruiterConnections: 0,
      communityCoverage: 0,
      topFiveCommunityShare: 0,
    },
    positions: [],
    roleIntentKeywords: [],
    topSearchTerms: [],
    topJobTitleKeywords: [],
    roleFamilyBreakdown: [],
    communities: [],
    bridgingCapital: {
      strengths: [],
      gaps: [],
      focusGaps: [],
      dormantDirectRoutes: [],
    },
    strongestConnections: [],
    recruiterConnections: [],
    targets: [],
    graph: {
      nodes: [
        {
          id: "self",
          label: "No data loaded",
          type: "self",
          size: 18,
          company: "",
          title: "Upload a LinkedIn export ZIP to begin.",
          x: 0,
          y: 0,
        },
      ],
      links: [],
    },
    notes: {
      methodology: [],
      caveats: [],
    },
  };
}

function writeAnalysisFiles(analysis) {
  fs.writeFileSync(analysisPath, `${JSON.stringify(analysis, null, 2)}\n`);
  fs.writeFileSync(dataJsPath, `window.LINKEDIN_ANALYSIS = ${JSON.stringify(analysis, null, 2)};\n`);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(`${JSON.stringify(payload)}\n`);
}

function sendFile(response, filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const contentType =
    extension === ".html"
      ? "text/html; charset=utf-8"
      : extension === ".css"
        ? "text/css; charset=utf-8"
        : extension === ".js"
          ? "application/javascript; charset=utf-8"
          : extension === ".json"
            ? "application/json; charset=utf-8"
            : "application/octet-stream";

  response.writeHead(200, {
    "content-type": contentType,
    "cache-control": "no-store",
  });
  fs.createReadStream(filePath).pipe(response);
}

function collectRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => {
      chunks.push(chunk);
      const totalSize = chunks.reduce((sum, item) => sum + item.length, 0);
      if (totalSize > 250 * 1024 * 1024) {
        reject(new Error("Upload too large"));
        request.destroy();
      }
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function findExportDirectory(rootDir) {
  const queue = [rootDir];

  while (queue.length) {
    const current = queue.shift();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    const fileNames = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
    if (REQUIRED_EXPORT_FILES.every((fileName) => fileNames.has(fileName))) {
      return current;
    }

    entries
      .filter((entry) => entry.isDirectory())
      .forEach((entry) => {
        queue.push(path.join(current, entry.name));
      });
  }

  return null;
}

async function regenerateFromZip(uploadBuffer, fileName = "linkedin-export.zip") {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "linkedview-"));
  const zipPath = path.join(tempRoot, fileName.replace(/[^a-zA-Z0-9._-]/g, "_"));
  const extractDir = path.join(tempRoot, "extract");
  fs.mkdirSync(extractDir, { recursive: true });

  try {
    fs.writeFileSync(zipPath, uploadBuffer);
    await execFileAsync("/usr/bin/unzip", ["-q", "-o", zipPath, "-d", extractDir], {
      cwd: workspaceRoot,
    });

    const exportDir = findExportDirectory(extractDir);
    if (!exportDir) {
      throw new Error("Could not find a LinkedIn export folder in the ZIP");
    }

    await execFileAsync(process.execPath, [generatorPath, exportDir], {
      cwd: workspaceRoot,
    });

    const analysis = JSON.parse(fs.readFileSync(analysisPath, "utf8"));
    analysis.exportFolder = path.basename(exportDir);
    writeAnalysisFiles(analysis);
    return analysis;
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function routeStatic(requestPath) {
  if (requestPath === "/" || requestPath === "/index.html") {
    return path.join(dashboardDir, "index.html");
  }

  const cleaned = requestPath.replace(/^\/+/, "");
  const candidate = path.join(dashboardDir, cleaned);
  if (!candidate.startsWith(dashboardDir)) {
    return null;
  }
  return candidate;
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || `${host}:${port}`}`);

    if (request.method === "GET" && url.pathname === "/api/analysis") {
      if (!fs.existsSync(analysisPath)) {
        sendJson(response, 404, { error: "No analysis found yet" });
        return;
      }
      sendJson(response, 200, JSON.parse(fs.readFileSync(analysisPath, "utf8")));
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/upload") {
      const body = await collectRequestBody(request);
      const fileName = url.searchParams.get("filename") || "linkedin-export.zip";
      const analysis = await regenerateFromZip(body, fileName);
      sendJson(response, 200, {
        ok: true,
        exportFolder: analysis.exportFolder,
        generatedAt: analysis.generatedAt,
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/reset") {
      const analysis = createEmptyAnalysis();
      writeAnalysisFiles(analysis);
      sendJson(response, 200, {
        ok: true,
        generatedAt: analysis.generatedAt,
      });
      return;
    }

    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }

    const filePath = routeStatic(url.pathname);
    if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }

    sendFile(response, filePath);
  } catch (error) {
    sendJson(response, 500, { error: error.message || "Unexpected server error" });
  }
});

server.listen(port, host, () => {
  console.log(`LinkedView server running at http://${host}:${port}`);
});
