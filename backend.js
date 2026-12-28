const codeOutput = document.querySelector("#codeOutput");
const activeFile = document.querySelector("#activeFile");
const lineCount = document.querySelector("#lineCount");
const runtimeStatus = document.querySelector("#runtimeStatus");
const runtimeClock = document.querySelector("#runtimeClock");
const codeTabs = [...document.querySelectorAll(".code-tab")];
const runGenerationTraceButton = document.querySelector("#runGenerationTrace");
const runSolverTraceButton = document.querySelector("#runSolverTrace");
const stopTrace = document.querySelector("#stopTrace");
const traceLog = document.querySelector("#traceLog");
const traceStatus = document.querySelector("#traceStatus");
const codeStream = document.querySelector("#codeStream");

let activeSource = "";
let activeSourceFile = "";
let traceTimer = null;
let liveSource = null;

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderWithLineNumbers(source) {
  return source
    .split("\n")
    .map((line, index) => {
      const number = String(index + 1).padStart(3, " ");
      return `<span class="line" data-line="${index + 1}"><span class="line-no">${number}</span>${escapeHtml(line)}</span>`;
    })
    .join("\n");
}

async function loadSource(fileName) {
  activeFile.textContent = fileName;
  codeOutput.textContent = "Loading source...";

  try {
    const response = await fetch(fileName, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const source = await response.text();
    activeSource = source;
    activeSourceFile = fileName;
    codeOutput.innerHTML = renderWithLineNumbers(source);
    lineCount.textContent = `${source.split("\n").length} lines`;
    runtimeStatus.textContent = "Source loaded";
  } catch (error) {
    codeOutput.textContent = `Could not load ${fileName}: ${error.message}`;
    lineCount.textContent = "0 lines";
    runtimeStatus.textContent = "Load error";
  }
}

function activateCodeTab(button) {
  for (const tab of codeTabs) tab.classList.toggle("active", tab === button);
  loadSource(button.dataset.file);
}

function updateClock() {
  runtimeClock.textContent = new Date().toLocaleTimeString();
}

function appendTrace(message) {
  const item = document.createElement("li");
  item.textContent = message;
  traceLog.append(item);
  while (traceLog.children.length > 28) traceLog.firstElementChild.remove();
  traceLog.scrollTop = traceLog.scrollHeight;
}

function functionRange(lines, startIndex) {
  let depth = 0;
  let hasOpened = false;
  for (let index = startIndex; index < lines.length; index += 1) {
    for (const char of lines[index]) {
      if (char === "{") {
        depth += 1;
        hasOpened = true;
      }
      if (char === "}") depth -= 1;
    }
    if (hasOpened && depth <= 0) return index;
  }
  return Math.min(lines.length - 1, startIndex + 16);
}

async function highlightFunction(functionName, focusOffset = 0, fileName = "app.py") {
  if (activeSourceFile !== fileName) {
    await loadSource(fileName);
    for (const tab of codeTabs) tab.classList.toggle("active", tab.dataset.file === fileName);
  }

  const lines = activeSource.split("\n");
  const lineIndex = lines.findIndex(
    (line) => line.includes(`function ${functionName}`) || line.includes(`def ${functionName}`),
  );
  if (lineIndex < 0) return;
  const endIndex = functionRange(lines, lineIndex);
  const focusIndex = Math.min(endIndex, lineIndex + focusOffset);

  for (const line of codeOutput.querySelectorAll(".line")) line.classList.remove("active-line", "active-block");
  for (let index = lineIndex; index <= endIndex; index += 1) {
    codeOutput.querySelector(`[data-line="${index + 1}"]`)?.classList.add("active-block");
  }
  const lineElement = codeOutput.querySelector(`[data-line="${focusIndex + 1}"]`);
  if (lineElement) {
    lineElement.classList.add("active-line");
  }
  appendCodeStream(functionName, lines, lineIndex, endIndex, focusIndex);
}

function appendCodeStream(functionName, lines, startIndex, endIndex, focusIndex) {
  const snippetStart = Math.max(startIndex, focusIndex - 3);
  const snippetEnd = Math.min(endIndex, focusIndex + 7);
  const block = document.createElement("article");
  block.className = "stream-block";
  block.innerHTML = `<strong>${functionName}</strong><pre><code>${lines
    .slice(snippetStart, snippetEnd + 1)
    .map((line, offset) => {
      const lineNumber = snippetStart + offset + 1;
      const active = lineNumber === focusIndex + 1 ? " stream-active" : "";
      return `<span class="stream-line${active}"><span class="line-no">${String(lineNumber).padStart(3, " ")}</span>${escapeHtml(line)}</span>`;
    })
    .join("\n")}</code></pre>`;
  codeStream.append(block);
  while (codeStream.children.length > 16) codeStream.firstElementChild.remove();
  codeStream.scrollTop = codeStream.scrollHeight;
}

function stopLiveTrace() {
  clearTimeout(traceTimer);
  if (liveSource) {
    liveSource.close();
    liveSource = null;
  }
  traceTimer = null;
  traceStatus.textContent = "Stopped";
}

function runLiveTrace(url, fallback) {
  stopLiveTrace();
  traceLog.innerHTML = "";
  codeStream.innerHTML = "";
  traceStatus.textContent = "Streaming";
  runtimeStatus.textContent = "Waiting for Python stream";

  try {
    liveSource = new EventSource(url);
    liveSource.onmessage = async (event) => {
      const payload = JSON.parse(event.data);
      runtimeStatus.textContent = payload.runtime;
      appendTrace(payload.message);
      await highlightFunction(payload.functionName, payload.focusOffset ?? 0, payload.fileName ?? "app.py");
    };
    liveSource.addEventListener("done", () => {
      traceStatus.textContent = "Complete";
      runtimeStatus.textContent = "Python stream complete";
      liveSource.close();
      liveSource = null;
    });
    liveSource.onerror = () => {
      appendTrace("Live stream unavailable. Running local trace fallback.");
      if (liveSource) liveSource.close();
      liveSource = null;
      fallback();
    };
  } catch (_error) {
    appendTrace("EventSource unavailable. Running local trace fallback.");
    fallback();
  }
}

function runTrace(events) {
  stopLiveTrace();
  traceLog.innerHTML = "";
  codeStream.innerHTML = "";
  traceStatus.textContent = "Running";
  let index = 0;

  async function next() {
    if (index >= events.length) {
      traceStatus.textContent = "Complete";
      runtimeStatus.textContent = "Trace complete";
      return;
    }

    const event = events[index];
    index += 1;
    runtimeStatus.textContent = event.runtime;
    appendTrace(event.message);
    await highlightFunction(event.functionName, event.focusOffset ?? 0, event.fileName ?? "app.py");
    traceTimer = setTimeout(next, event.delay ?? 520);
  }

  next();
}

function runGeneratorTrace() {
  runLiveTrace("/api/live/generate?algorithm=prim&solver=bfs&complexity=35&seed=backend-live", runGeneratorTraceFallback);
}

function runGeneratorTraceFallback() {
  runTrace([
    { fileName: "app.py", functionName: "api_generate", runtime: "POST /api/generate", message: "FastAPI receives the maze generation request.", focusOffset: 1 },
    { fileName: "app.py", functionName: "odd_size_from_complexity", runtime: "Compute size", message: "Python converts complexity into an odd grid size.", focusOffset: 1 },
    { fileName: "app.py", functionName: "prim", runtime: "Generate grid", message: "The Python generator creates a wall grid and starts carving.", focusOffset: 1 },
    { fileName: "app.py", functionName: "prim", runtime: "Track frontier", message: "Frontier cells are collected and randomly selected.", focusOffset: 15 },
    { fileName: "app.py", functionName: "prim", runtime: "Carve corridor", message: "A frontier cell connects to the maze and becomes a corridor.", focusOffset: 30 },
    { fileName: "app.py", functionName: "choose_start_exit", runtime: "Choose endpoints", message: "Python places the start on an edge and chooses a far exit.", focusOffset: 4 },
    { fileName: "app.py", functionName: "solve_maze", runtime: "Pre-solve", message: "The backend precomputes the selected solver trace.", focusOffset: 1 },
    { fileName: "app.py", functionName: "api_generate", runtime: "Return JSON", message: "Python returns grid, operations, endpoints, and solution trace.", focusOffset: 8 },
  ]);
}

function runSolverTrace() {
  runLiveTrace("/api/live/solve?solver=bfs", runSolverTraceFallback);
}

function runSolverTraceFallback() {
  runTrace([
    { fileName: "app.py", functionName: "api_solve", runtime: "POST /api/solve", message: "FastAPI receives the solve request.", focusOffset: 1 },
    { fileName: "app.py", functionName: "solve_maze", runtime: "Select solver", message: "Python dispatches to BFS, DFS, Dijkstra, A Star, or Greedy.", focusOffset: 1 },
    { fileName: "app.py", functionName: "solve_bfs", runtime: "Explore graph", message: "BFS initializes queue, distance map, parent map, and trace list.", focusOffset: 2 },
    { fileName: "app.py", functionName: "solve_bfs", runtime: "Visit cell", message: "The next queue cell becomes the current explored cell.", focusOffset: 8 },
    { fileName: "app.py", functionName: "trace_step", runtime: "Capture trace", message: "Python snapshots current cell, frontier, and parents.", focusOffset: 0 },
    { fileName: "app.py", functionName: "walkable_neighbors", runtime: "Scan neighbors", message: "Python filters legal neighboring corridor cells.", focusOffset: 1 },
    { fileName: "app.py", functionName: "solve_bfs", runtime: "Push frontier", message: "New cells are pushed into the frontier queue.", focusOffset: 18 },
    { fileName: "app.py", functionName: "reconstruct", runtime: "Reconstruct path", message: "Python follows parent links from exit back to start.", focusOffset: 8 },
  ]);
}

for (const button of codeTabs) {
  button.addEventListener("click", () => activateCodeTab(button));
}

runGenerationTraceButton.addEventListener("click", runGeneratorTrace);
runSolverTraceButton.addEventListener("click", runSolverTrace);
stopTrace.addEventListener("click", stopLiveTrace);

updateClock();
setInterval(updateClock, 1000);
loadSource("app.py");
