const analysis = window.LINKEDIN_ANALYSIS;

if (!analysis) {
  throw new Error("LinkedIn analysis data missing. Run the generator first.");
}

const heroCopy = document.getElementById("hero-copy");
const heroCard = document.getElementById("hero-card");
const uploadForm = document.getElementById("upload-form");
const zipUploadInput = document.getElementById("zip-upload");
const uploadButton = document.getElementById("upload-button");
const resetButton = document.getElementById("reset-button");
const uploadStatus = document.getElementById("upload-status");
const metricGrid = document.getElementById("metric-grid");
const strengthList = document.getElementById("strength-list");
const gapList = document.getElementById("gap-list");
const communityBars = document.getElementById("community-bars");
const focusGapList = document.getElementById("focus-gap-list");
const targetCards = document.getElementById("target-cards");
const strongConnectionList = document.getElementById("strong-connection-list");
const recruiterList = document.getElementById("recruiter-list");
const roleKeywords = document.getElementById("role-keywords");
const roleFamilyCloud = document.getElementById("role-family-cloud");
const targetFilter = document.getElementById("target-filter");
const tieFilter = document.getElementById("tie-filter");
const tieFilterValue = document.getElementById("tie-filter-value");
const graphViewMode = document.getElementById("graph-view-mode");
const graphLabelMode = document.getElementById("graph-label-mode");
const toggleConnections = document.getElementById("toggle-connections");
const toggleCommunities = document.getElementById("toggle-communities");
const toggleTargets = document.getElementById("toggle-targets");
const zoomOutButton = document.getElementById("zoom-out");
const zoomInButton = document.getElementById("zoom-in");
const zoomResetButton = document.getElementById("zoom-reset");
const zoomFitButton = document.getElementById("zoom-fit");
const zoomStatus = document.getElementById("zoom-status");
const graphDetailTitle = document.getElementById("graph-detail-title");
const graphDetailBody = document.getElementById("graph-detail-body");
const canvas = document.getElementById("network-canvas");
const context = canvas.getContext("2d");
const tabButtons = [...document.querySelectorAll(".tab-button")];
const tabPanels = [...document.querySelectorAll(".tab-panel")];

const targetById = new Map(analysis.targets.map((target) => [target.id, target]));
const communityById = new Map(analysis.communities.map((community) => [community.id, community]));
const graphNodeById = new Map(analysis.graph.nodes.map((node) => [node.id, node]));
const connectionInsightById = new Map();

analysis.strongestConnections.forEach((connection) => {
  connectionInsightById.set(connection.id, connection);
});
analysis.recruiterConnections.forEach((connection) => {
  if (!connectionInsightById.has(connection.id)) {
    connectionInsightById.set(connection.id, connection);
  }
});
analysis.targets.forEach((target) => {
  target.directConnections.forEach((connection) => {
    if (!connectionInsightById.has(connection.id)) {
      connectionInsightById.set(connection.id, connection);
    }
  });
});

const state = {
  activeTab: "overview",
  selectedNodeId: "self",
  drawnNodes: [],
  drawnLinks: [],
  coords: new Map(),
  viewMode: "all",
  labelMode: "important",
  showConnections: true,
  showCommunities: true,
  showTargets: true,
  zoom: 1,
  panX: 0,
  panY: 0,
  viewport: null,
  dragging: false,
  dragMoved: false,
  dragStartX: 0,
  dragStartY: 0,
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(dateIso) {
  if (!dateIso) {
    return "No recent signal";
  }
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(dateIso));
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function activationLabel(tieStrength) {
  return tieStrength >= 6 ? "warm" : tieStrength >= 3 ? "reachable" : "cold";
}

function activateTab(tabName) {
  state.activeTab = tabName;
  tabButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tab === tabName);
  });
  tabPanels.forEach((panel) => {
    panel.classList.toggle("is-active", panel.dataset.panel === tabName);
  });
}

function setUploadStatus(message, tone = "") {
  uploadStatus.textContent = message;
  uploadStatus.classList.remove("is-error", "is-success");
  if (tone) {
    uploadStatus.classList.add(tone);
  }
}

function setZoom(nextZoom) {
  state.zoom = Math.max(0.5, Math.min(6, nextZoom));
  zoomStatus.textContent = `${Math.round(state.zoom * 100)}%`;
}

function resetView() {
  state.panX = 0;
  state.panY = 0;
  setZoom(1);
}

function renderHero() {
  const { profile, summary } = analysis;
  if (!summary.totalConnections) {
    heroCopy.textContent = "The dashboard is clear. Upload a LinkedIn export ZIP to generate network, bridging-capital, and side-door analysis from scratch.";
    heroCard.innerHTML = `
      <div class="big-number">0</div>
      <p>No LinkedIn export is currently loaded.</p>
      <p>Use <strong>Analyze ZIP</strong> to populate the dashboard with fresh data.</p>
      <p>Use <strong>Reset</strong> any time you want a clean slate before loading the next export.</p>
    `;
    return;
  }
  heroCopy.textContent = `${profile.name} has ${summary.totalConnections} exported first-degree connections across ${summary.communityCoverage} visible communities. ${summary.directTargetCoverage} target companies already have a direct side door, while ${summary.totalTargets - summary.directTargetCoverage} still require new bridge building.`;

  heroCard.innerHTML = `
    <div class="big-number">${summary.directTargetCoverage}/${summary.totalTargets}</div>
    <p>target companies already have a direct first-degree route in the export.</p>
    <p><strong>${summary.warmTargetCoverage}</strong> of those routes look warm enough to activate without a cold start.</p>
    <p>${summary.recruiterConnections} recruiter-like connections can act as universal side doors when direct target coverage is missing.</p>
  `;
}

function renderMetrics() {
  const metrics = [
    {
      value: analysis.summary.totalConnections,
      label: "first-degree connections in the export",
    },
    {
      value: `${analysis.summary.topFiveCommunityShare}%`,
      label: "of the network sits in the top 5 communities",
    },
    {
      value: analysis.summary.connectionsWithMessages,
      label: "connections have message history",
    },
    {
      value: analysis.summary.recruiterConnections,
      label: "recruiter-like routes in the network",
    },
  ];

  metricGrid.innerHTML = metrics
    .map(
      (metric) => `
        <div class="metric">
          <strong>${metric.value}</strong>
          <span>${metric.label}</span>
        </div>
      `,
    )
    .join("");

  strengthList.innerHTML = analysis.bridgingCapital.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  gapList.innerHTML = analysis.bridgingCapital.gaps.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  if (!analysis.bridgingCapital.strengths.length) {
    strengthList.innerHTML = "<li>Upload a LinkedIn export ZIP to populate this section.</li>";
  }
  if (!analysis.bridgingCapital.gaps.length) {
    gapList.innerHTML = "<li>Reset leaves the dashboard empty until a new export is analyzed.</li>";
  }
}

function renderCommunityBars() {
  const top = analysis.communities.slice(0, 10);
  const max = top[0]?.count || 1;
  communityBars.innerHTML = top
    .map(
      (community) => `
        <div class="bar-row">
          <div class="bar-label">${escapeHtml(community.name)}</div>
          <div class="bar"><div class="bar-fill" style="width:${(community.count / max) * 100}%"></div></div>
          <div class="bar-value">${community.count}</div>
        </div>
      `,
    )
    .join("");

  focusGapList.innerHTML = analysis.bridgingCapital.focusGaps
    .slice(0, 8)
    .map(
      (gap) => `
        <article class="mini-card compact-card">
          <header>
            <h3>${escapeHtml(gap.company)}</h3>
            <span class="status-pill cold">gap</span>
          </header>
          <div class="meta-row">
            <span>intent score ${gap.score}</span>
            <span>${escapeHtml(gap.why)}</span>
          </div>
        </article>
      `,
    )
    .join("");
  if (!analysis.bridgingCapital.focusGaps.length) {
    focusGapList.innerHTML = '<article class="mini-card compact-card"><div class="meta-row"><span>No gaps yet. Load a dataset first.</span></div></article>';
  }
}

function renderTargets() {
  const filter = targetFilter.value;
  const visibleTargets = analysis.targets.filter((target) => filter === "all" || target.status === filter);

  targetCards.innerHTML = visibleTargets
    .slice(0, 20)
    .map((target) => {
      const routeChips = target.directConnections.length
        ? target.directConnections
            .slice(0, 4)
            .map(
              (route) => `
                <div class="route-chip">
                  ${route.url ? `<a class="profile-link" href="${route.url}" target="_blank" rel="noreferrer">${escapeHtml(route.name)}</a>` : escapeHtml(route.name)}
                  <small>${escapeHtml(route.title || route.company)} · ${escapeHtml(route.tieLabel)}</small>
                </div>
              `,
            )
            .join("")
        : target.recruiterConnections
            .slice(0, 3)
            .map(
              (route) => `
                <div class="route-chip cold">
                  ${route.url ? `<a class="profile-link" href="${route.url}" target="_blank" rel="noreferrer">${escapeHtml(route.name)}</a>` : escapeHtml(route.name)}
                  <small>${escapeHtml(route.title || route.company)} · fallback recruiter route</small>
                </div>
              `,
            )
            .join("");

      return `
        <article class="target-card">
          <header>
            <h3>${escapeHtml(target.company)}</h3>
            <span class="status-pill ${target.status}">${escapeHtml(target.status)}</span>
          </header>
          <div class="meta-row">
            <span>${pluralize(target.signals.applications, "application")}</span>
            <span>${pluralize(target.signals.savedJobs, "saved job")}</span>
            <span>${pluralize(target.signals.follows, "follow")}</span>
            <span>last signal ${formatDate(target.latestSignalDate)}</span>
          </div>
          <div class="meta-row">
            <span>intent score ${target.score}</span>
            <span>route strength ${target.routeStrength}</span>
            <span>${pluralize(target.directConnections.length, "direct route")}</span>
          </div>
          <div class="route-list">${routeChips}</div>
        </article>
      `;
    })
    .join("");
  if (!visibleTargets.length) {
    targetCards.innerHTML = '<article class="target-card"><div class="meta-row"><span>No target companies loaded yet. Upload a LinkedIn export ZIP to analyze side doors.</span></div></article>';
  }
}

function renderConnectionList() {
  strongConnectionList.innerHTML = analysis.strongestConnections
    .map(
      (connection) => `
        <article class="mini-card">
          <header>
            <h3>${connection.url ? `<a class="profile-link" href="${connection.url}" target="_blank" rel="noreferrer">${escapeHtml(connection.name)}</a>` : escapeHtml(connection.name)}</h3>
            <span class="status-pill ${activationLabel(connection.tieStrength)}">${escapeHtml(connection.tieLabel)}</span>
          </header>
          <div class="meta-row">
            <span>${escapeHtml(connection.company || "No company listed")}</span>
            <span>${escapeHtml(connection.title || "No title listed")}</span>
          </div>
          <div class="meta-row">
            <span>${pluralize(connection.messageCount, "message")}</span>
            <span>${connection.lastMessageDate ? `last touch ${formatDate(connection.lastMessageDate)}` : "no message history"}</span>
          </div>
        </article>
      `,
    )
    .join("");

  recruiterList.innerHTML = analysis.recruiterConnections
    .map(
      (connection) => `
        <article class="mini-card">
          <header>
            <h3>${connection.url ? `<a class="profile-link" href="${connection.url}" target="_blank" rel="noreferrer">${escapeHtml(connection.name)}</a>` : escapeHtml(connection.name)}</h3>
            <span class="status-pill ${activationLabel(connection.tieStrength)}">${escapeHtml(connection.tieLabel)}</span>
          </header>
          <div class="meta-row">
            <span>${escapeHtml(connection.company || "No company listed")}</span>
            <span>${escapeHtml(connection.title || "No title listed")}</span>
          </div>
        </article>
      `,
    )
    .join("");
  if (!analysis.strongestConnections.length) {
    strongConnectionList.innerHTML = '<article class="mini-card"><div class="meta-row"><span>No connection bench yet. Upload data first.</span></div></article>';
  }
  if (!analysis.recruiterConnections.length) {
    recruiterList.innerHTML = '<article class="mini-card"><div class="meta-row"><span>No recruiter routes yet. Upload data first.</span></div></article>';
  }
}

function renderTokens() {
  roleKeywords.innerHTML = analysis.roleIntentKeywords
    .map((item) => `<span class="token">${escapeHtml(item.keyword)} <small>${item.count}</small></span>`)
    .join("");

  roleFamilyCloud.innerHTML = analysis.roleFamilyBreakdown
    .map((item) => `<span class="token">${escapeHtml(item.family)} <small>${item.count}</small></span>`)
    .join("");
  if (!analysis.roleIntentKeywords.length) {
    roleKeywords.innerHTML = '<span class="token">No keywords yet</span>';
  }
  if (!analysis.roleFamilyBreakdown.length) {
    roleFamilyCloud.innerHTML = '<span class="token">No role families yet</span>';
  }
}

function buildAdjacency(links) {
  const adjacency = new Map();
  links.forEach((link) => {
    if (!adjacency.has(link.source)) adjacency.set(link.source, []);
    if (!adjacency.has(link.target)) adjacency.set(link.target, []);
    adjacency.get(link.source).push(link.target);
    adjacency.get(link.target).push(link.source);
  });
  return adjacency;
}

function shortestPathFor(nodeId, links) {
  if (nodeId === "self") {
    return ["self"];
  }

  const adjacency = buildAdjacency(links);
  const queue = [["self"]];
  const visited = new Set(["self"]);

  while (queue.length) {
    const path = queue.shift();
    const current = path[path.length - 1];
    const neighbors = adjacency.get(current) || [];
    for (const next of neighbors) {
      if (visited.has(next)) {
        continue;
      }
      const nextPath = [...path, next];
      if (next === nodeId) {
        return nextPath;
      }
      visited.add(next);
      queue.push(nextPath);
    }
  }

  return null;
}

function getNodeById(nodeId) {
  return graphNodeById.get(nodeId) || null;
}

function getBaseVisibleGraph() {
  const minTie = Number(tieFilter.value);
  const nodes = analysis.graph.nodes.filter((node) => {
    if (node.type === "connection") {
      return state.showConnections && (node.tieStrength || 0) >= minTie;
    }
    if (node.type === "community") {
      return state.showCommunities;
    }
    if (node.type === "target") {
      return state.showTargets;
    }
    return true;
  });

  const nodeIds = new Set(nodes.map((node) => node.id));
  const links = analysis.graph.links.filter((link) => nodeIds.has(link.source) && nodeIds.has(link.target));
  return { nodes, links };
}

function getVisibleGraph() {
  const { nodes: baseNodes, links: baseLinks } = getBaseVisibleGraph();
  const nodeMap = new Map(baseNodes.map((node) => [node.id, node]));

  if (state.viewMode === "all") {
    return { nodes: baseNodes, links: baseLinks };
  }

  const visibleIds = new Set(["self"]);

  if (state.viewMode === "targets") {
    baseNodes.forEach((node) => {
      if (node.type === "target" || (node.type === "connection" && node.isTargetRoute)) {
        visibleIds.add(node.id);
      }
    });
  }

  if (state.viewMode === "strong") {
    baseNodes.forEach((node) => {
      if (node.type === "connection" && (node.tieStrength || 0) >= Math.max(Number(tieFilter.value), 6)) {
        visibleIds.add(node.id);
      }
    });
  }

  if (state.viewMode === "selected") {
    const selectedNode = nodeMap.get(state.selectedNodeId) || nodeMap.get("self");
    visibleIds.add(selectedNode.id);

    if (selectedNode.id === "self") {
      baseNodes
        .filter((node) => node.type === "connection")
        .sort((a, b) => (b.tieStrength || 0) - (a.tieStrength || 0))
        .slice(0, 28)
        .forEach((node) => visibleIds.add(node.id));
    } else {
      const path = shortestPathFor(selectedNode.id, baseLinks) || [];
      path.forEach((id) => visibleIds.add(id));
      baseLinks.forEach((link) => {
        if (link.source === selectedNode.id || link.target === selectedNode.id) {
          visibleIds.add(link.source);
          visibleIds.add(link.target);
        }
      });

      if (selectedNode.type === "community") {
        baseNodes
          .filter((node) => node.type === "connection" && node.communityId === selectedNode.id)
          .sort((a, b) => (b.tieStrength || 0) - (a.tieStrength || 0))
          .slice(0, 18)
          .forEach((node) => visibleIds.add(node.id));
      }
    }
  }

  const expanded = new Set(visibleIds);
  baseLinks.forEach((link) => {
    if (visibleIds.has(link.source) || visibleIds.has(link.target)) {
      expanded.add(link.source);
      expanded.add(link.target);
    }
  });

  const nodes = baseNodes.filter((node) => expanded.has(node.id));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const links = baseLinks.filter((link) => nodeIds.has(link.source) && nodeIds.has(link.target));
  return { nodes, links };
}

function shortestPath(nodeId) {
  return shortestPathFor(nodeId, state.drawnLinks);
}

function nodeTypeLabel(node) {
  if (node.type === "self") return "You";
  if (node.type === "connection") return "1st-degree connection";
  if (node.type === "community") return "Community cluster";
  return "Target company";
}

function describePath(path) {
  if (!path) {
    return {
      degreeLabel: "No visible route",
      routeText: "This node is disconnected under the current graph filter and export data.",
    };
  }

  if (path.length === 1) {
    return {
      degreeLabel: "0 degrees",
      routeText: "This is you.",
    };
  }

  const labels = path.map((id) => getNodeById(id)?.label || id);
  return {
    degreeLabel: `${path.length - 1} hop${path.length - 1 === 1 ? "" : "s"} away`,
    routeText: labels.join(" -> "),
  };
}

function shouldLabelNode(node, selectedNodeSet) {
  if (state.labelMode === "all") {
    return true;
  }
  if (state.labelMode === "selected") {
    return selectedNodeSet.has(node.id);
  }
  return selectedNodeSet.has(node.id) || node.type !== "connection" || node.size >= 10 || node.isTargetRoute;
}

function drawNodeLabel(node, point) {
  context.fillStyle = "#1f1a16";
  context.strokeStyle = "rgba(255, 251, 245, 0.95)";
  context.lineWidth = 5;
  context.lineJoin = "round";
  context.font = node.type === "self" ? "700 18px Avenir Next" : "600 13px Avenir Next";
  context.strokeText(node.label, point.x + node.size + 6, point.y + 3);
  context.fillText(node.label, point.x + node.size + 6, point.y + 3);
}

function renderGraphDetail() {
  const node = getNodeById(state.selectedNodeId) || getNodeById("self");
  const path = shortestPath(node.id);
  const pathInfo = describePath(path);
  graphDetailTitle.textContent = node.label;

  if (node.type === "self") {
    graphDetailBody.innerHTML = `
      <div class="detail-card">
        <div class="detail-kicker">${nodeTypeLabel(node)}</div>
        <h3>${escapeHtml(node.title || analysis.profile.headline)}</h3>
        <p>${escapeHtml(analysis.profile.location || analysis.profile.industry || "")}</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Visible graph position</div>
        <p>${pathInfo.degreeLabel}. Use Selected neighborhood or Target routes when the full graph is too dense.</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Navigation help</div>
        <ul class="detail-list">
          <li>Wheel to zoom in and out.</li>
          <li>Drag the canvas to pan.</li>
          <li>Click a node to focus its shortest visible route from you.</li>
        </ul>
      </div>
    `;
    return;
  }

  if (node.type === "connection") {
    const insight = connectionInsightById.get(node.id) || {};
    const targetCompanies = node.targetCompanies?.length
      ? node.targetCompanies.map((company) => `<span class="route-chip">${escapeHtml(company)}</span>`).join("")
      : `<span class="route-chip cold">No target-company route currently attached</span>`;

    graphDetailBody.innerHTML = `
      <div class="detail-card">
        <div class="detail-kicker">${nodeTypeLabel(node)}</div>
        <h3>${node.url ? `<a class="profile-link" href="${node.url}" target="_blank" rel="noreferrer">${escapeHtml(node.label)}</a>` : escapeHtml(node.label)}</h3>
        <p>${escapeHtml(node.title || "No title listed")} at ${escapeHtml(node.company || "No company listed")}</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Degree of separation</div>
        <p><strong>${pathInfo.degreeLabel}</strong></p>
        <p>${escapeHtml(pathInfo.routeText)}</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Connection quality</div>
        <div class="detail-metrics">
          <span class="route-chip">${escapeHtml(node.tieLabel || "Unknown tie")}</span>
          <span class="route-chip">${node.tieStrength ?? 0} tie score</span>
          ${insight.messageCount != null ? `<span class="route-chip">${pluralize(insight.messageCount, "message")}</span>` : ""}
          ${insight.lastMessageDate ? `<span class="route-chip">last touch ${formatDate(insight.lastMessageDate)}</span>` : ""}
        </div>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Side doors this person unlocks</div>
        <div class="route-list">${targetCompanies}</div>
      </div>
    `;
    return;
  }

  if (node.type === "community") {
    const community = communityById.get(node.id);
    graphDetailBody.innerHTML = `
      <div class="detail-card">
        <div class="detail-kicker">${nodeTypeLabel(node)}</div>
        <h3>${escapeHtml(node.label)}</h3>
        <p>${community ? `${community.count} visible members in this cluster.` : "Cluster from the network graph."}</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Degree of separation</div>
        <p><strong>${pathInfo.degreeLabel}</strong></p>
        <p>${escapeHtml(pathInfo.routeText)}</p>
      </div>
      <div class="detail-card">
        <div class="detail-kicker">Community signal</div>
        <div class="detail-metrics">
          <span class="route-chip">${community?.count ?? 0} members</span>
          <span class="route-chip">avg tie ${community?.avgTieStrength ?? 0}</span>
          <span class="route-chip">${escapeHtml(community?.topRoleFamily || "Unknown role mix")}</span>
          <span class="route-chip">${community?.targetOverlapCount ?? 0} target overlaps</span>
        </div>
      </div>
    `;
    return;
  }

  const target = targetById.get(node.id);
  const directRoutes = target?.directConnections?.length
    ? target.directConnections
        .slice(0, 5)
        .map(
          (route) => `
            <div class="route-chip">
              ${route.url ? `<a class="profile-link" href="${route.url}" target="_blank" rel="noreferrer">${escapeHtml(route.name)}</a>` : escapeHtml(route.name)}
              <small>${escapeHtml(route.title || route.company)} · ${escapeHtml(route.tieLabel)}</small>
            </div>
          `,
        )
        .join("")
    : `<div class="route-chip cold">No direct first-degree route in this export</div>`;

  graphDetailBody.innerHTML = `
    <div class="detail-card">
      <div class="detail-kicker">${nodeTypeLabel(node)}</div>
      <h3>${escapeHtml(node.label)}</h3>
      <p>${target ? `${pluralize(target.signals.applications, "application")}, ${pluralize(target.signals.savedJobs, "saved job")}, and ${pluralize(target.signals.follows, "follow")} in the export.` : "Target company signal."}</p>
    </div>
    <div class="detail-card">
      <div class="detail-kicker">Degree of separation</div>
      <p><strong>${pathInfo.degreeLabel}</strong></p>
      <p>${escapeHtml(pathInfo.routeText)}</p>
    </div>
    <div class="detail-card">
      <div class="detail-kicker">Access summary</div>
      <div class="detail-metrics">
        <span class="route-chip ${target?.status === "cold" ? "cold" : ""}">${escapeHtml(target?.status || "unknown")}</span>
        <span class="route-chip">intent ${target?.score ?? 0}</span>
        <span class="route-chip">route ${target?.routeStrength ?? 0}</span>
        <span class="route-chip">${pluralize(target?.directConnections?.length ?? 0, "direct route")}</span>
      </div>
    </div>
    <div class="detail-card">
      <div class="detail-kicker">Best visible routes</div>
      <div class="route-list">${directRoutes}</div>
    </div>
  `;
}

function drawGraph() {
  const minTie = Number(tieFilter.value);
  tieFilterValue.textContent = String(minTie);

  const { nodes, links } = getVisibleGraph();
  state.drawnNodes = nodes;
  state.drawnLinks = links;
  state.coords = new Map();

  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  if (!nodes.length) {
    renderGraphDetail();
    return;
  }

  if (!nodes.some((node) => node.id === state.selectedNodeId)) {
    state.selectedNodeId = "self";
  }

  const xs = nodes.map((node) => node.x);
  const ys = nodes.map((node) => node.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const baseScale = Math.min((width - 140) / spanX, (height - 140) / spanY);
  const centerX = minX + spanX / 2;
  const centerY = minY + spanY / 2;
  state.viewport = { centerX, centerY, baseScale };

  nodes.forEach((node) => {
    const x = (node.x - centerX) * baseScale * state.zoom + width / 2 + state.panX;
    const y = (node.y - centerY) * baseScale * state.zoom + height / 2 + state.panY;
    state.coords.set(node.id, { x, y, radius: node.size });
  });

  const selectedPath = shortestPath(state.selectedNodeId);
  const selectedNodeSet = new Set(selectedPath || []);
  const selectedEdgeSet = new Set();
  if (selectedPath && selectedPath.length > 1) {
    for (let index = 0; index < selectedPath.length - 1; index += 1) {
      const a = selectedPath[index];
      const b = selectedPath[index + 1];
      selectedEdgeSet.add(`${a}|${b}`);
      selectedEdgeSet.add(`${b}|${a}`);
    }
  }

  context.lineCap = "round";

  links.forEach((link) => {
    const source = state.coords.get(link.source);
    const target = state.coords.get(link.target);
    if (!source || !target) {
      return;
    }
    context.beginPath();
    context.moveTo(source.x, source.y);
    context.lineTo(target.x, target.y);
    const inPath = selectedEdgeSet.has(`${link.source}|${link.target}`);
    context.strokeStyle = inPath
      ? "rgba(15, 118, 110, 0.68)"
      : link.kind === "target-route"
        ? "rgba(185, 28, 28, 0.28)"
        : link.kind === "membership"
          ? "rgba(37, 99, 235, 0.14)"
          : "rgba(71, 85, 105, 0.08)";
    context.lineWidth = inPath ? 4.2 : Math.min(3.2, 0.5 + link.weight);
    context.stroke();
  });

  nodes.forEach((node) => {
    const point = state.coords.get(node.id);
    let fill = "#475569";
    if (node.type === "self") fill = "#0f766e";
    if (node.type === "community") fill = "#2563eb";
    if (node.type === "target") fill = node.status === "warm" ? "#991b1b" : node.status === "reachable" ? "#c2410c" : "#7c2d12";

    context.beginPath();
    context.arc(point.x, point.y, node.size, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.globalAlpha = node.type === "connection" ? 0.86 : 0.94;
    context.fill();
    context.globalAlpha = 1;

    if (selectedNodeSet.has(node.id)) {
      context.beginPath();
      context.arc(point.x, point.y, node.size + 4, 0, Math.PI * 2);
      context.strokeStyle = "#0f766e";
      context.lineWidth = 2.5;
      context.stroke();
    }

    if (shouldLabelNode(node, selectedNodeSet)) {
      drawNodeLabel(node, point);
    }
  });

  renderGraphDetail();
}

function hitTestGraph(clientX, clientY) {
  const bounds = canvas.getBoundingClientRect();
  const scaleX = canvas.width / bounds.width;
  const scaleY = canvas.height / bounds.height;
  const x = (clientX - bounds.left) * scaleX;
  const y = (clientY - bounds.top) * scaleY;

  let nearest = null;
  for (const node of state.drawnNodes) {
    const point = state.coords.get(node.id);
    if (!point) {
      continue;
    }
    const dx = point.x - x;
    const dy = point.y - y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const hitRadius = Math.max(point.radius + 8, 12);
    if (distance <= hitRadius && (!nearest || distance < nearest.distance)) {
      nearest = { node, distance };
    }
  }
  return nearest?.node || null;
}

function bindEvents() {
  tabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activateTab(button.dataset.tab);
    });
  });

  targetFilter.addEventListener("change", renderTargets);
  tieFilter.addEventListener("input", drawGraph);

  graphViewMode.addEventListener("change", () => {
    state.viewMode = graphViewMode.value;
    drawGraph();
  });
  graphLabelMode.addEventListener("change", () => {
    state.labelMode = graphLabelMode.value;
    drawGraph();
  });
  toggleConnections.addEventListener("change", () => {
    state.showConnections = toggleConnections.checked;
    drawGraph();
  });
  toggleCommunities.addEventListener("change", () => {
    state.showCommunities = toggleCommunities.checked;
    drawGraph();
  });
  toggleTargets.addEventListener("change", () => {
    state.showTargets = toggleTargets.checked;
    drawGraph();
  });

  zoomInButton.addEventListener("click", () => {
    setZoom(state.zoom * 1.2);
    drawGraph();
  });
  zoomOutButton.addEventListener("click", () => {
    setZoom(state.zoom / 1.2);
    drawGraph();
  });
  zoomResetButton.addEventListener("click", () => {
    resetView();
    drawGraph();
  });
  zoomFitButton.addEventListener("click", () => {
    resetView();
    drawGraph();
  });

  canvas.addEventListener("click", (event) => {
    if (state.dragMoved) {
      state.dragMoved = false;
      return;
    }

    const hit = hitTestGraph(event.clientX, event.clientY);
    if (!hit) {
      return;
    }
    state.selectedNodeId = hit.id;
    if (state.viewMode === "all") {
      state.viewMode = "selected";
      graphViewMode.value = "selected";
    }
    drawGraph();
  });

  canvas.addEventListener("mousedown", (event) => {
    state.dragging = true;
    state.dragMoved = false;
    state.dragStartX = event.clientX;
    state.dragStartY = event.clientY;
    canvas.style.cursor = "grabbing";
  });

  window.addEventListener("mouseup", () => {
    state.dragging = false;
    canvas.style.cursor = "default";
  });

  canvas.addEventListener("mousemove", (event) => {
    if (state.dragging) {
      const dx = event.clientX - state.dragStartX;
      const dy = event.clientY - state.dragStartY;
      state.panX += dx;
      state.panY += dy;
      state.dragStartX = event.clientX;
      state.dragStartY = event.clientY;
      state.dragMoved = true;
      drawGraph();
      canvas.style.cursor = "grabbing";
      return;
    }

    canvas.style.cursor = hitTestGraph(event.clientX, event.clientY) ? "pointer" : "default";
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      if (!state.viewport) {
        return;
      }

      const bounds = canvas.getBoundingClientRect();
      const scaleX = canvas.width / bounds.width;
      const scaleY = canvas.height / bounds.height;
      const x = (event.clientX - bounds.left) * scaleX;
      const y = (event.clientY - bounds.top) * scaleY;
      const { centerX, centerY, baseScale } = state.viewport;
      const previousZoom = state.zoom;
      const worldX = (x - canvas.width / 2 - state.panX) / (baseScale * previousZoom) + centerX;
      const worldY = (y - canvas.height / 2 - state.panY) / (baseScale * previousZoom) + centerY;

      setZoom(state.zoom * (event.deltaY < 0 ? 1.12 : 0.9));
      state.panX = x - (worldX - centerX) * baseScale * state.zoom - canvas.width / 2;
      state.panY = y - (worldY - centerY) * baseScale * state.zoom - canvas.height / 2;
      drawGraph();
    },
    { passive: false },
  );

  uploadForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (location.protocol === "file:") {
      setUploadStatus("Open the dashboard through the local server first. Static file mode cannot process ZIP uploads.", "is-error");
      return;
    }

    const file = zipUploadInput.files?.[0];
    if (!file) {
      setUploadStatus("Choose a LinkedIn export ZIP first.", "is-error");
      return;
    }

    uploadButton.disabled = true;
    resetButton.disabled = true;
    setUploadStatus(`Uploading ${file.name} and rebuilding the dashboard...`);

    try {
      const response = await fetch(`/api/upload?filename=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: {
          "content-type": "application/zip",
        },
        body: file,
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Upload failed");
      }

      setUploadStatus(`Loaded ${payload.exportFolder}. Refreshing the dashboard...`, "is-success");
      window.location.reload();
    } catch (error) {
      setUploadStatus(error.message || "Upload failed", "is-error");
      uploadButton.disabled = false;
      resetButton.disabled = false;
    }
  });

  resetButton.addEventListener("click", async () => {
    if (location.protocol === "file:") {
      setUploadStatus("Open the dashboard through the local server first. Static file mode cannot reset the stored analysis.", "is-error");
      return;
    }

    uploadButton.disabled = true;
    resetButton.disabled = true;
    setUploadStatus("Resetting the dashboard to a clean slate...");

    try {
      const response = await fetch("/api/reset", { method: "POST" });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Reset failed");
      }
      setUploadStatus(`Dashboard cleared at ${payload.generatedAt}. Refreshing...`, "is-success");
      window.location.reload();
    } catch (error) {
      setUploadStatus(error.message || "Reset failed", "is-error");
      uploadButton.disabled = false;
      resetButton.disabled = false;
    }
  });
}

renderHero();
renderMetrics();
renderCommunityBars();
renderTargets();
renderConnectionList();
renderTokens();
resetView();
bindEvents();
drawGraph();
