# LinkedView

LinkedView is a local LinkedIn export analysis app. It turns a LinkedIn data export into a dashboard for:

- visualizing your first-degree network graph
- spotting concentration and bridging-capital gaps
- ranking side doors into target companies
- surfacing warm connectors and recruiter routes

The app runs entirely on your machine. There is no external API dependency.

## What the app does

Given a LinkedIn export, LinkedView derives:

- network communities based on company and role clustering
- tie strength inferred from messages, invites, recency, recruiter/leadership signals, and company overlap
- target companies from company follows, saved jobs, and job applications
- direct and fallback side-door routes into those targets
- a navigable graph with shortest visible route inspection

## App structure

Key files:

- `dashboard/index.html`: dashboard shell and UI layout
- `dashboard/app.js`: client-side rendering, graph interaction, upload/reset behavior
- `dashboard/styles.css`: dashboard styling
- `dashboard/analysis.json`: generated analysis payload
- `dashboard/data.js`: browser-ready wrapper around the generated analysis
- `scripts/generate-linkedin-dashboard.mjs`: analysis generator for extracted export folders
- `scripts/serve-dashboard.mjs`: local HTTP server for upload, reset, and dashboard hosting

## Requirements

- Node.js
- `unzip` available on the machine

The local upload flow uses the system `unzip` binary to unpack LinkedIn export ZIP files.

## Recommended way to run

Start the local server from the project root:

```bash
node scripts/serve-dashboard.mjs
```

Then open:

```text
http://127.0.0.1:4311
```

If you want to use a different port:

```bash
PORT=4312 node scripts/serve-dashboard.mjs
```

## Main workflow

### 1. Start clean or keep the current dataset

When the app loads, it shows whatever is currently stored in `dashboard/analysis.json`.

Use `Reset` if you want to wipe the current dataset and return to an empty dashboard state before loading a new export.

### 2. Upload a LinkedIn export ZIP

Use the upload control in the header:

- choose a LinkedIn export `.zip`
- click `Analyze ZIP`

The server will:

1. accept the uploaded ZIP
2. extract it to a temporary directory
3. find the actual LinkedIn export folder inside the ZIP
4. run the analysis generator
5. rewrite `dashboard/analysis.json` and `dashboard/data.js`
6. refresh the dashboard

### 3. Explore the tabs

- `Overview`: top-level metrics, concentration, and intent signals
- `Network`: graph exploration with click-through route inspection
- `Side Doors`: target companies ranked by access warmth
- `Connectors`: strongest ties and recruiter-like fallback routes

## Reset behavior

The `Reset` button is a real clean-slate action, not a cosmetic clear.

It calls `POST /api/reset`, which replaces the stored analysis with an empty dataset:

- connection counts become `0`
- graph becomes an empty-state node
- side-door and connector lists clear out
- the dashboard is ready for a fresh ZIP upload

## Graph controls

The Network tab supports:

- minimum tie-strength filtering
- view modes:
  - `All visible nodes`
  - `Selected neighborhood`
  - `Strong ties only`
  - `Target routes only`
- label density modes:
  - `Important only`
  - `Selected path only`
  - `All visible labels`
- node-type toggles:
  - connections
  - communities
  - targets
- zoom in / zoom out
- fit and reset
- mouse-wheel zoom
- drag-to-pan
- node click to inspect the shortest visible route from you

## API endpoints

The local server exposes:

- `GET /api/analysis`
  - returns the currently stored analysis payload
- `POST /api/upload?filename=<name>.zip`
  - accepts a LinkedIn export ZIP and regenerates the dashboard
- `POST /api/reset`
  - clears the stored dataset to an empty state

## Direct generator usage

If you already have an extracted LinkedIn export folder, you can bypass upload and generate directly:

```bash
node scripts/generate-linkedin-dashboard.mjs path/to/Complete_LinkedInDataExport
```

That rewrites:

- `dashboard/analysis.json`
- `dashboard/data.js`

This direct mode is useful for scripted regeneration, but it does not provide upload or reset actions by itself.

## Static file mode

You can open `dashboard/index.html` directly as a static file, but there are important limitations:

- ZIP upload will not work
- reset will not work
- the page can only display whatever is already present in `dashboard/data.js`

For normal use, run the local server.

## How analysis is inferred

Current heuristics include:

- target companies:
  - company follows
  - saved jobs
  - job applications
- tie strength:
  - message history volume
  - recent activity
  - invite activity
  - overlap with your employer history
  - recruiter / leadership / customer-success cues
- community grouping:
  - company clusters for the largest visible employers
  - fallback role-family clusters for the rest

## Expected LinkedIn export contents

The generator expects a standard LinkedIn export and relies especially on:

- `Profile.csv`
- `Connections.csv`
- `Positions.csv`
- `messages.csv`
- `Invitations.csv`
- `Company Follows.csv`
- `Jobs/Job Applications.csv`
- `Jobs/Saved Jobs.csv`
- `SearchQueries.csv`

For ZIP upload, the server only needs to find a folder that contains at least:

- `Profile.csv`
- `Connections.csv`
- `Positions.csv`

## Public repo hygiene

If you are publishing this repo publicly:

- do not commit any real LinkedIn export folder or ZIP
- do not commit generated `dashboard/analysis.json` or `dashboard/data.js` from your own data
- do not leave local absolute paths in docs
- use generic example paths like `path/to/Complete_LinkedInDataExport`

The generated analysis files can contain personal names, companies, message-derived signals, and target-company interests from the uploaded export.

## Generated artifacts

The dashboard state is persisted in:

- `dashboard/analysis.json`: canonical generated analysis
- `dashboard/data.js`: browser bootstrap payload

That means the latest loaded dataset persists between page reloads until you either:

- upload a new ZIP
- run the generator directly
- click `Reset`

## Troubleshooting

### Upload does nothing

Make sure you opened the app through `http://127.0.0.1:4311` and not by double-clicking `index.html`.

### Reset does nothing

Same cause as above: reset only works through the local server.

### Port 4311 is already in use

Run on another port:

```bash
PORT=4312 node scripts/serve-dashboard.mjs
```

Then open `http://127.0.0.1:4312`.

### ZIP upload fails

Check:

- the file is a LinkedIn export ZIP, not a random archive
- the archive actually contains the LinkedIn export folder
- `unzip` is available on your machine

### Graph is too cluttered

Use the Network tab controls:

- increase minimum tie strength
- switch to `Selected neighborhood`
- hide one or more node types
- reduce labels to `Selected path only`
- use zoom and pan instead of reading the whole graph at once

## Limitations

- The dataset is limited to what LinkedIn includes in an export.
- The graph only reflects first-degree connections from the export.
- Missing email, company, or title fields in the export reduce graph precision.
- Side doors are inferred heuristically; they are useful prioritization signals, not ground truth.

## Current state

The app currently supports:

- extracted-folder generation
- local ZIP upload
- clean-slate reset
- persisted local dataset
- interactive graph exploration with route inspection

It does not currently support:

- multi-user storage
- historical dataset comparison
- automatic browser opening
- remote deployment or hosted auth
