const canvas = document.querySelector("#mazeCanvas");
const ctx = canvas.getContext("2d");

const tabButtons = [...document.querySelectorAll(".tab-button")];
const tabPanels = [...document.querySelectorAll(".tab-panel")];
const complexitySlider = document.querySelector("#complexitySlider");
const complexityValue = document.querySelector("#complexityValue");
const speedSlider = document.querySelector("#speedSlider");
const speedValue = document.querySelector("#speedValue");
const seedInput = document.querySelector("#seedInput");
const algorithmSelect = document.querySelector("#algorithmSelect");
const solverSelect = document.querySelector("#solverSelect");
const generateButton = document.querySelector("#generateButton");
const solveButton = document.querySelector("#solveButton");
const resetButton = document.querySelector("#resetButton");
const compareButton = document.querySelector("#compareButton");
const pauseButton = document.querySelector("#pauseButton");
const stepButton = document.querySelector("#stepButton");
const exportButton = document.querySelector("#exportButton");
const statusText = document.querySelector("#statusText");
const sizeMetric = document.querySelector("#sizeMetric");
const cellMetric = document.querySelector("#cellMetric");
const algorithmMetric = document.querySelector("#algorithmMetric");
const pathMetric = document.querySelector("#pathMetric");
const solverMetric = document.querySelector("#solverMetric");
const exploredMetric = document.querySelector("#exploredMetric");
const timeMetric = document.querySelector("#timeMetric");
const compareBody = document.querySelector("#compareBody");
const solverDescription = document.querySelector("#solverDescription");
const solverProgress = document.querySelector("#solverProgress");
const frontierToggle = document.querySelector("#frontierToggle");
const currentToggle = document.querySelector("#currentToggle");
const arrowsToggle = document.querySelector("#arrowsToggle");
const heatmapToggle = document.querySelector("#heatmapToggle");
const heuristicToggle = document.querySelector("#heuristicToggle");
const compareOverlayToggle = document.querySelector("#compareOverlayToggle");

const WALL = 0;
const FLOOR = 1;

const palette = {
  bg: "#050607",
  wall: "#e9eadf",
  floor: "#111417",
  floorAlt: "#171b1f",
  start: "#36d17c",
  exit: "#ef4444",
  carved: "rgba(246, 200, 76, 0.55)",
};

let maze;
let animationTimer = null;
let rng = Math.random;
let solverPlayback = null;

const algorithms = {
  prim: { label: "Prim's", createPlan: createPrimMazePlan },
  backtracker: { label: "Backtracker", createPlan: createBacktrackerMazePlan },
  kruskal: { label: "Kruskal", createPlan: createKruskalMazePlan },
  "binary-tree": { label: "Binary Tree", createPlan: createBinaryTreeMazePlan },
  sidewinder: { label: "Sidewinder", createPlan: createSidewinderMazePlan },
};

const solvers = {
  bfs: {
    label: "BFS",
    description: "BFS expands evenly outward and guarantees the shortest path.",
    explored: "rgba(34, 211, 238, 0.3)",
    path: "rgba(246, 200, 76, 0.9)",
    solve: solveBfs,
  },
  dfs: {
    label: "DFS",
    description: "DFS dives down one corridor before backtracking; it does not guarantee the shortest path.",
    explored: "rgba(139, 92, 246, 0.3)",
    path: "rgba(196, 181, 253, 0.92)",
    solve: solveDfs,
  },
  dijkstra: {
    label: "Dijkstra",
    description: "Dijkstra expands the lowest-cost frontier first; here every move costs one.",
    explored: "rgba(52, 211, 153, 0.3)",
    path: "rgba(110, 231, 183, 0.92)",
    solve: solveDijkstra,
  },
  astar: {
    label: "A Star",
    description: "A Star balances distance traveled with estimated distance to the exit.",
    explored: "rgba(251, 146, 60, 0.3)",
    path: "rgba(253, 186, 116, 0.94)",
    solve: solveAStar,
  },
  greedy: {
    label: "Greedy",
    description: "Greedy Best-First chases the exit estimate quickly, but may miss the shortest route.",
    explored: "rgba(244, 114, 182, 0.3)",
    path: "rgba(249, 168, 212, 0.94)",
    solve: solveGreedy,
  },
};

function oddSizeFromComplexity(value) {
  const min = 31;
  const max = 83;
  let size = min + Math.round(((max - min) * value) / 100);
  if (size % 2 === 0) size += 1;
  return size;
}

function hashSeed(seed) {
  let hash = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  return () => {
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    return (hash ^= hash >>> 16) >>> 0;
  };
}

function seededRandom(seed) {
  let value = hashSeed(seed)();
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function now() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function animationDelay(base) {
  const speed = Number(speedSlider.value);
  return Math.max(4, Math.round(base * (1.35 - speed / 100)));
}

function generationBatch(totalOperations) {
  const speed = Number(speedSlider.value);
  const divisor = 360 - speed * 2.4;
  return Math.max(1, Math.floor(totalOperations / Math.max(80, divisor)));
}

function key(cell) {
  return `${cell.r},${cell.c}`;
}

function randomItem(items) {
  return items[Math.floor(rng() * items.length)];
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function neighborLinks(cell, size) {
  return [
    { r: cell.r - 2, c: cell.c, wr: cell.r - 1, wc: cell.c },
    { r: cell.r + 2, c: cell.c, wr: cell.r + 1, wc: cell.c },
    { r: cell.r, c: cell.c - 2, wr: cell.r, wc: cell.c - 1 },
    { r: cell.r, c: cell.c + 2, wr: cell.r, wc: cell.c + 1 },
  ].filter((next) => next.r > 0 && next.r < size - 1 && next.c > 0 && next.c < size - 1);
}

function addFrontiers(cell, grid, frontiers, frontierKeys) {
  for (const next of neighborLinks(cell, grid.length)) {
    const nextKey = key(next);
    if (grid[next.r][next.c] === WALL && !frontierKeys.has(nextKey)) {
      frontiers.push({ r: next.r, c: next.c });
      frontierKeys.add(nextKey);
    }
  }
}

function createPrimMazePlan(size) {
  const grid = Array.from({ length: size }, () => Array(size).fill(WALL));
  const frontiers = [];
  const frontierKeys = new Set();
  const operations = [];
  const start = {
    r: 1 + Math.floor(rng() * ((size - 1) / 2)) * 2,
    c: 1 + Math.floor(rng() * ((size - 1) / 2)) * 2,
  };

  grid[start.r][start.c] = FLOOR;
  operations.push({ cells: [{ ...start }], frontiers: [] });
  addFrontiers(start, grid, frontiers, frontierKeys);

  while (frontiers.length) {
    const frontierIndex = Math.floor(rng() * frontiers.length);
    const frontier = frontiers.splice(frontierIndex, 1)[0];
    frontierKeys.delete(key(frontier));

    const carvedNeighbors = neighborLinks(frontier, size).filter((cell) => grid[cell.r][cell.c] === FLOOR);
    if (!carvedNeighbors.length) continue;

    const neighbor = randomItem(carvedNeighbors);
    const wall = {
      r: frontier.r + Math.sign(neighbor.r - frontier.r),
      c: frontier.c + Math.sign(neighbor.c - frontier.c),
    };

    grid[wall.r][wall.c] = FLOOR;
    grid[frontier.r][frontier.c] = FLOOR;
    addFrontiers(frontier, grid, frontiers, frontierKeys);
    operations.push({
      cells: [{ ...wall }, { ...frontier }],
      head: { ...frontier },
    });
  }

  return { grid, operations };
}

function createBacktrackerMazePlan(size) {
  const grid = Array.from({ length: size }, () => Array(size).fill(WALL));
  const operations = [];
  const stack = [{ r: 1, c: 1 }];
  grid[1][1] = FLOOR;
  operations.push({ cells: [{ r: 1, c: 1 }], head: { r: 1, c: 1 } });

  while (stack.length) {
    const current = stack[stack.length - 1];
    const neighbors = shuffle(neighborLinks(current, size)).filter((next) => grid[next.r][next.c] === WALL);

    if (!neighbors.length) {
      stack.pop();
      continue;
    }

    const next = neighbors[0];
    grid[next.wr][next.wc] = FLOOR;
    grid[next.r][next.c] = FLOOR;
    operations.push({
      cells: [
        { r: next.wr, c: next.wc },
        { r: next.r, c: next.c },
      ],
      head: { r: next.r, c: next.c },
    });
    stack.push({ r: next.r, c: next.c });
  }

  return { grid, operations };
}

function createKruskalMazePlan(size) {
  const grid = Array.from({ length: size }, () => Array(size).fill(WALL));
  const operations = [];
  const parent = new Map();
  const edges = [];

  function find(cellKey) {
    let root = cellKey;
    while (parent.get(root) !== root) root = parent.get(root);
    let cursor = cellKey;
    while (parent.get(cursor) !== cursor) {
      const next = parent.get(cursor);
      parent.set(cursor, root);
      cursor = next;
    }
    return root;
  }

  function union(a, b) {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return false;
    parent.set(rootB, rootA);
    return true;
  }

  for (let r = 1; r < size - 1; r += 2) {
    for (let c = 1; c < size - 1; c += 2) {
      const cell = { r, c };
      grid[r][c] = FLOOR;
      parent.set(key(cell), key(cell));
      operations.push({ cells: [cell], head: cell });
      for (const next of [
        { r: r + 2, c, wr: r + 1, wc: c },
        { r, c: c + 2, wr: r, wc: c + 1 },
      ]) {
        if (next.r < size - 1 && next.c < size - 1) {
          edges.push({ a: cell, b: { r: next.r, c: next.c }, wall: { r: next.wr, c: next.wc } });
        }
      }
    }
  }

  for (const edge of shuffle(edges)) {
    if (!union(key(edge.a), key(edge.b))) continue;
    grid[edge.wall.r][edge.wall.c] = FLOOR;
    operations.push({ cells: [edge.wall], head: edge.wall });
  }

  return { grid, operations };
}

function createBinaryTreeMazePlan(size) {
  const grid = Array.from({ length: size }, () => Array(size).fill(WALL));
  const operations = [];

  for (let r = 1; r < size - 1; r += 2) {
    for (let c = 1; c < size - 1; c += 2) {
      const cell = { r, c };
      grid[r][c] = FLOOR;
      const choices = [];
      if (r > 1) choices.push({ r: r - 1, c });
      if (c < size - 2) choices.push({ r, c: c + 1 });
      const carved = [cell];
      if (choices.length) {
        const wall = randomItem(choices);
        grid[wall.r][wall.c] = FLOOR;
        carved.push(wall);
      }
      operations.push({ cells: carved, head: cell });
    }
  }

  return { grid, operations };
}

function createSidewinderMazePlan(size) {
  const grid = Array.from({ length: size }, () => Array(size).fill(WALL));
  const operations = [];

  for (let r = 1; r < size - 1; r += 2) {
    let run = [];
    for (let c = 1; c < size - 1; c += 2) {
      const cell = { r, c };
      grid[r][c] = FLOOR;
      run.push(cell);
      const atEasternBoundary = c >= size - 2;
      const atNorthernBoundary = r === 1;
      const closeRun = atEasternBoundary || (!atNorthernBoundary && rng() < 0.5);
      const carved = [cell];

      if (closeRun) {
        const member = randomItem(run);
        if (!atNorthernBoundary) {
          const north = { r: member.r - 1, c: member.c };
          grid[north.r][north.c] = FLOOR;
          carved.push(north);
        }
        run = [];
      } else {
        const east = { r, c: c + 1 };
        grid[east.r][east.c] = FLOOR;
        carved.push(east);
      }

      operations.push({ cells: carved, head: cell });
    }
  }

  return { grid, operations };
}

function floorCells(grid) {
  const cells = [];
  for (let r = 1; r < grid.length - 1; r += 1) {
    for (let c = 1; c < grid[r].length - 1; c += 1) {
      if (grid[r][c] === FLOOR) cells.push({ r, c });
    }
  }
  return cells;
}

function plainBfsDistances(grid, start) {
  const queue = [start];
  const distances = new Map([[key(start), 0]]);
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    const base = distances.get(key(cell));

    for (const [dr, dc] of dirs) {
      const next = { r: cell.r + dr, c: cell.c + dc };
      if (grid[next.r]?.[next.c] !== FLOOR || distances.has(key(next))) continue;
      distances.set(key(next), base + 1);
      queue.push(next);
    }
  }

  return distances;
}

function chooseStartExit(grid) {
  const edgeOptions = [];
  for (let c = 1; c < grid.length - 1; c += 2) {
    if (grid[1][c] === FLOOR) edgeOptions.push({ start: { r: 0, c }, entry: { r: 1, c } });
    if (grid[grid.length - 2][c] === FLOOR) {
      edgeOptions.push({ start: { r: grid.length - 1, c }, entry: { r: grid.length - 2, c } });
    }
  }
  for (let r = 1; r < grid.length - 1; r += 2) {
    if (grid[r][1] === FLOOR) edgeOptions.push({ start: { r, c: 0 }, entry: { r, c: 1 } });
    if (grid[r][grid.length - 2] === FLOOR) {
      edgeOptions.push({ start: { r, c: grid.length - 1 }, entry: { r, c: grid.length - 2 } });
    }
  }

  const edge = randomItem(edgeOptions);
  const start = edge.start;
  grid[start.r][start.c] = FLOOR;
  const distances = plainBfsDistances(grid, start);
  const reachable = floorCells(grid)
    .map((cell) => ({ ...cell, distance: distances.get(key(cell)) ?? -1 }))
    .filter((cell) => cell.distance > 0)
    .sort((a, b) => b.distance - a.distance);
  const farthestBand = reachable.slice(0, Math.max(8, Math.floor(reachable.length * 0.18)));
  const exit = randomItem(farthestBand);
  return { start, exit: { r: exit.r, c: exit.c } };
}

function cloneGrid(grid) {
  return grid.map((row) => [...row]);
}

function walkableNeighbors(grid, cell) {
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  return dirs
    .map(([dr, dc]) => ({ r: cell.r + dr, c: cell.c + dc }))
    .filter((next) => {
      const tile = grid[next.r]?.[next.c];
      return tile !== undefined && tile !== WALL;
    });
}

function heuristic(a, b) {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
}

function makeTraceStep(current, frontier, prev) {
  return {
    current: { ...current },
    frontier: frontier.map((cell) => ({ r: cell.r, c: cell.c })),
    parents: new Map(prev),
  };
}

function distanceHeatmap(grid, start) {
  const distances = plainBfsDistances(grid, start);
  let maxDistance = 1;
  for (const distance of distances.values()) maxDistance = Math.max(maxDistance, distance);
  return { distances, maxDistance };
}

function reconstructSolution(exit, prev, explored, distance, trace = []) {
  const exitKey = key(exit);
  if (distance === undefined) {
    return {
      found: false,
      explored,
      path: [],
      distance: 0,
      exploredCount: explored.length,
      timeMs: 0,
      trace,
      parents: prev,
    };
  }

  const path = [];
  let cursor = exitKey;
  while (cursor) {
    const [r, c] = cursor.split(",").map(Number);
    path.push({ r, c });
    cursor = prev.get(cursor);
  }
  path.reverse();
  return { found: true, explored, path, distance, exploredCount: explored.length, timeMs: 0, trace, parents: prev };
}

function withTiming(solve) {
  const started = now();
  const solution = solve();
  solution.timeMs = now() - started;
  return solution;
}

function solveBfs(currentMaze) {
  return withTiming(() => {
    const { grid, start, exit } = currentMaze;
    const queue = [start];
    const dist = new Map([[key(start), 0]]);
    const prev = new Map();
    const explored = [];
    const trace = [];

    for (let head = 0; head < queue.length; head += 1) {
      const cell = queue[head];
      explored.push(cell);
      trace.push(makeTraceStep(cell, queue.slice(head + 1), prev));
      if (cell.r === exit.r && cell.c === exit.c) break;

      const currentKey = key(cell);
      const currentDistance = dist.get(currentKey);

      for (const step of walkableNeighbors(grid, cell)) {
        const nextDistance = currentDistance + 1;
        const landingKey = key(step);

        if (dist.has(landingKey) && dist.get(landingKey) <= nextDistance) continue;
        dist.set(landingKey, nextDistance);
        prev.set(landingKey, currentKey);
        queue.push(step);
      }
    }

    return reconstructSolution(exit, prev, explored, dist.get(key(exit)), trace);
  });
}

function solveDfs(currentMaze) {
  return withTiming(() => {
    const { grid, start, exit } = currentMaze;
    const stack = [start];
    const visited = new Set([key(start)]);
    const depth = new Map([[key(start), 0]]);
    const prev = new Map();
    const explored = [];
    const trace = [];

    while (stack.length) {
      const cell = stack.pop();
      explored.push(cell);
      trace.push(makeTraceStep(cell, stack, prev));
      if (cell.r === exit.r && cell.c === exit.c) break;

      for (const next of walkableNeighbors(grid, cell).reverse()) {
        const nextKey = key(next);
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        depth.set(nextKey, depth.get(key(cell)) + 1);
        prev.set(nextKey, key(cell));
        stack.push(next);
      }
    }

    return reconstructSolution(exit, prev, explored, depth.get(key(exit)), trace);
  });
}

function solveDijkstra(currentMaze) {
  return solvePrioritySearch(currentMaze, (nextDistance) => nextDistance);
}

function solveAStar(currentMaze) {
  return solvePrioritySearch(currentMaze, (nextDistance, next, exit) => nextDistance + heuristic(next, exit));
}

function solveGreedy(currentMaze) {
  return solvePrioritySearch(currentMaze, (_nextDistance, next, exit) => heuristic(next, exit));
}

function solvePrioritySearch(currentMaze, priorityFor) {
  return withTiming(() => {
    const { grid, start, exit } = currentMaze;
    const open = [{ cell: start, priority: 0 }];
    const dist = new Map([[key(start), 0]]);
    const prev = new Map();
    const explored = [];
    const closed = new Set();
    const trace = [];

    while (open.length) {
      open.sort((a, b) => a.priority - b.priority);
      const { cell } = open.shift();
      const cellKey = key(cell);
      if (closed.has(cellKey)) continue;
      closed.add(cellKey);
      explored.push(cell);
      trace.push(makeTraceStep(cell, open.map((entry) => entry.cell), prev));
      if (cell.r === exit.r && cell.c === exit.c) break;

      for (const next of walkableNeighbors(grid, cell)) {
        const nextKey = key(next);
        const nextDistance = dist.get(cellKey) + 1;
        if (dist.has(nextKey) && dist.get(nextKey) <= nextDistance) continue;
        dist.set(nextKey, nextDistance);
        prev.set(nextKey, cellKey);
        open.push({ cell: next, priority: priorityFor(nextDistance, next, exit) });
      }
    }

    return reconstructSolution(exit, prev, explored, dist.get(key(exit)), trace);
  });
}

function solveCurrentMaze(currentMaze) {
  return (solvers[solverSelect.value] ?? solvers.bfs).solve(currentMaze);
}

function normalizeSolution(solution) {
  if (!solution) return null;
  return {
    ...solution,
    trace: (solution.trace ?? []).map((step) => ({
      current: step.current,
      frontier: step.frontier ?? [],
      parents: new Map(step.parents ?? []),
    })),
    parents: new Map(solution.parents ?? []),
  };
}

async function postApi(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json();
}

async function solveCurrentMazeWithBackend(currentMaze, solver = solverSelect.value) {
  const solution = await postApi("/api/solve", {
    grid: currentMaze.grid,
    start: currentMaze.start,
    exit: currentMaze.exit,
    solver,
  });
  return normalizeSolution(solution);
}

async function compareSolversWithBackend(currentMaze) {
  return postApi("/api/compare", {
    grid: currentMaze.grid,
    start: currentMaze.start,
    exit: currentMaze.exit,
  });
}

async function buildMaze() {
  clearTimeout(animationTimer);
  rng = seededRandom(`${seedInput.value || "maze"}:${algorithmSelect.value}:${complexitySlider.value}`);
  const complexity = Number(complexitySlider.value);
  const size = oddSizeFromComplexity(complexity);
  const selectedAlgorithm = algorithms[algorithmSelect.value] ?? algorithms.prim;
  let plan = null;
  let backendPayload = null;

  try {
    backendPayload = await postApi("/api/generate", {
      algorithm: algorithmSelect.value,
      solver: solverSelect.value,
      complexity,
      seed: seedInput.value || "maze",
    });
    plan = { grid: backendPayload.grid, operations: backendPayload.operations };
  } catch (error) {
    console.warn("Python backend unavailable; using browser fallback.", error);
    plan = selectedAlgorithm.createPlan(size);
  }

  const visualGrid = Array.from({ length: size }, () => Array(size).fill(WALL));

  maze = {
    grid: visualGrid,
    start: null,
    exit: null,
    solution: null,
    explored: new Set(),
    path: new Set(),
    carvedTrail: [],
    frontier: new Set(),
    current: null,
    parents: new Map(),
    heatmap: null,
    compareOverlay: [],
  };
  compareBody.innerHTML = `<tr><td colspan="4">Run Compare</td></tr>`;
  solverProgress.value = 0;
  pauseButton.disabled = true;
  stepButton.disabled = true;
  updateMetrics();
  drawMaze();
  generateButton.disabled = true;
  solveButton.disabled = true;
  statusText.textContent = `Generating maze with ${selectedAlgorithm.label}...`;

  let index = 0;
  function revealGeneration() {
    const batch = generationBatch(plan.operations.length);

    for (let i = 0; i < batch && index < plan.operations.length; i += 1, index += 1) {
      const operation = plan.operations[index];
      for (const cell of operation.cells) {
        visualGrid[cell.r][cell.c] = FLOOR;
      }
      if (operation.head) {
        maze.carvedTrail.push(operation.head);
        if (maze.carvedTrail.length > 32) maze.carvedTrail.shift();
      }
    }

    drawMaze();

    if (index < plan.operations.length) {
      animationTimer = setTimeout(revealGeneration, animationDelay(16));
      return;
    }

    if (backendPayload) {
      finalizeBackendMaze(backendPayload);
    } else {
      finalizeGeneratedMaze(plan.grid, complexity);
    }
  }

  revealGeneration();
}

function finalizeBackendMaze(payload) {
  const grid = cloneGrid(payload.grid);
  const completed = {
    grid,
    start: payload.start,
    exit: payload.exit,
    solution: normalizeSolution(payload.solution),
    explored: new Set(),
    path: new Set(),
    carvedTrail: [],
    frontier: new Set(),
    current: null,
    parents: new Map(),
    heatmap: distanceHeatmap(grid, payload.start),
    compareOverlay: [],
  };

  maze = completed;
  maze.explored = new Set();
  maze.path = new Set();
  maze.carvedTrail = [];
  maze.frontier = new Set();
  maze.current = null;
  maze.parents = new Map();
  maze.compareOverlay = [];
  solverProgress.value = 0;
  pauseButton.disabled = true;
  stepButton.disabled = true;
  updateMetrics();
  drawMaze();
  generateButton.disabled = false;
  solveButton.disabled = !maze.solution?.found;
  statusText.textContent = maze.solution?.found
    ? "Maze generated by Python backend."
    : "Python backend generated a maze with no safe route.";
}

function finalizeGeneratedMaze(baseGrid, complexity) {
  const grid = cloneGrid(baseGrid);
  const { start, exit } = chooseStartExit(grid);

  const completed = {
    grid,
    start,
    exit,
    solution: null,
    explored: new Set(),
    path: new Set(),
    carvedTrail: [],
    frontier: new Set(),
    current: null,
    parents: new Map(),
    heatmap: distanceHeatmap(grid, start),
    compareOverlay: [],
  };
  completed.solution = solveCurrentMaze(completed);

  maze = completed;
  maze.explored = new Set();
  maze.path = new Set();
  maze.carvedTrail = [];
  maze.frontier = new Set();
  maze.current = null;
  maze.parents = new Map();
  maze.compareOverlay = [];
  solverProgress.value = 0;
  pauseButton.disabled = true;
  stepButton.disabled = true;
  updateMetrics();
  drawMaze();
  generateButton.disabled = false;
  solveButton.disabled = !maze.solution.found;
  statusText.textContent = maze.solution.found
    ? "Maze generated. Start is on the edge."
    : "Generated maze has no safe route. Try again.";
}

function updateMetrics() {
  complexityValue.textContent = `${complexitySlider.value}%`;
  speedValue.textContent = `${speedSlider.value}%`;
  sizeMetric.textContent = `${maze.grid.length} x ${maze.grid.length}`;
  cellMetric.textContent = String(floorCells(maze.grid).length);
  algorithmMetric.textContent = algorithms[algorithmSelect.value]?.label ?? "Prim's";
  solverMetric.textContent = solvers[solverSelect.value]?.label ?? "BFS";
  refreshSolverDescription();
  pathMetric.textContent = maze.solution?.found ? `${maze.solution.distance} steps` : "-";
  exploredMetric.textContent = maze.solution?.found ? String(maze.solution.exploredCount) : "-";
  timeMetric.textContent = maze.solution?.found ? `${maze.solution.timeMs.toFixed(2)} ms` : "-";
}

function resetSolutionView() {
  clearTimeout(animationTimer);
  solverPlayback = null;
  if (!maze) return;
  maze.explored = new Set();
  maze.path = new Set();
  maze.carvedTrail = [];
  maze.frontier = new Set();
  maze.current = null;
  maze.parents = new Map();
  solverProgress.value = 0;
  pauseButton.textContent = "Pause";
  pauseButton.disabled = true;
  stepButton.disabled = true;
  drawMaze();
  generateButton.disabled = false;
  solveButton.disabled = !maze.solution?.found;
  statusText.textContent = "Solver view reset.";
}

function drawMaze() {
  const grid = maze.grid;
  const size = grid.length;
  const cell = canvas.width / size;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const x = c * cell;
      const y = r * cell;
      const tile = grid[r][c];
      const cellKey = `${r},${c}`;

      ctx.fillStyle = tile === WALL ? "#d7d8cf" : (r + c) % 2 ? palette.floor : palette.floorAlt;
      ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));

      if (tile === WALL && cell >= 8) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
        ctx.fillRect(x, y, Math.ceil(cell), Math.max(1, cell * 0.12));
        ctx.fillRect(x, y, Math.max(1, cell * 0.12), Math.ceil(cell));
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.fillRect(x, y + cell * 0.84, Math.ceil(cell), Math.max(1, cell * 0.16));
        ctx.fillRect(x + cell * 0.84, y, Math.max(1, cell * 0.16), Math.ceil(cell));
      }

      if (tile !== WALL && heatmapToggle.checked && maze.heatmap?.distances.has(cellKey)) {
        const distance = maze.heatmap.distances.get(cellKey);
        const alpha = Math.min(0.34, 0.05 + (distance / maze.heatmap.maxDistance) * 0.29);
        ctx.fillStyle = `rgba(34, 211, 238, ${alpha})`;
        ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
      }

      if (tile !== WALL && heuristicToggle.checked && maze.exit) {
        const estimate = heuristic({ r, c }, maze.exit);
        const maxEstimate = maze.grid.length * 2;
        const alpha = Math.max(0.03, 0.26 - (estimate / maxEstimate) * 0.22);
        ctx.fillStyle = `rgba(251, 146, 60, ${alpha})`;
        ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
      }

      if (maze.explored.has(cellKey)) {
        ctx.fillStyle = (solvers[solverSelect.value] ?? solvers.bfs).explored;
        ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
      }

      if (frontierToggle.checked && maze.frontier?.has(cellKey)) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.46)";
        ctx.fillRect(x + cell * 0.18, y + cell * 0.18, cell * 0.64, cell * 0.64);
      }

      if (maze.path.has(cellKey)) {
        ctx.fillStyle = (solvers[solverSelect.value] ?? solvers.bfs).path;
        ctx.fillRect(x + cell * 0.22, y + cell * 0.22, cell * 0.56, cell * 0.56);
      }

    }
  }

  if (compareOverlayToggle.checked) drawCompareOverlay();
  if (arrowsToggle.checked) drawParentArrows();
  if (currentToggle.checked && maze.current) drawCurrentCell();
  drawCarvedTrail();
  if (maze.start) drawMarker(maze.start, palette.start, "START");
  if (maze.exit) drawMarker(maze.exit, palette.exit, "END");
}

function drawCurrentCell() {
  const cell = canvas.width / maze.grid.length;
  const x = maze.current.c * cell + cell / 2;
  const y = maze.current.r * cell + cell / 2;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x, y, cell * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#031012";
  ctx.lineWidth = Math.max(1, cell * 0.08);
  ctx.stroke();
}

function drawParentArrows() {
  if (!maze.parents?.size) return;
  const cell = canvas.width / maze.grid.length;
  ctx.strokeStyle = "rgba(238, 240, 232, 0.38)";
  ctx.lineWidth = Math.max(1, cell * 0.06);

  for (const [childKey, parentKey] of maze.parents.entries()) {
    if (!maze.explored.has(childKey)) continue;
    const [cr, cc] = childKey.split(",").map(Number);
    const [pr, pc] = parentKey.split(",").map(Number);
    const sx = cc * cell + cell / 2;
    const sy = cr * cell + cell / 2;
    const ex = pc * cell + cell / 2;
    const ey = pr * cell + cell / 2;
    const mx = sx + (ex - sx) * 0.34;
    const my = sy + (ey - sy) * 0.34;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.stroke();
  }
}

function drawCompareOverlay() {
  if (!maze.compareOverlay?.length) return;
  const cell = canvas.width / maze.grid.length;
  const offsets = [
    [0.22, 0.22],
    [0.58, 0.22],
    [0.22, 0.58],
    [0.58, 0.58],
    [0.4, 0.4],
  ];

  maze.compareOverlay.forEach((layer, index) => {
    ctx.fillStyle = layer.color;
    const [ox, oy] = offsets[index % offsets.length];
    for (const cellKey of layer.cells) {
      const [r, c] = cellKey.split(",").map(Number);
      ctx.fillRect(c * cell + cell * ox, r * cell + cell * oy, cell * 0.2, cell * 0.2);
    }
  });
}

async function compareSolvers() {
  if (!maze?.start || !maze?.exit) return;
  const previousSolver = solverSelect.value;
  compareButton.disabled = true;
  compareBody.innerHTML = `<tr><td colspan="4">Comparing...</td></tr>`;
  statusText.textContent = "Comparing all solvers...";
  const rows = [];

  try {
    let backendResults = null;
    try {
      backendResults = await compareSolversWithBackend(maze);
    } catch (error) {
      console.warn("Python compare backend unavailable; using browser fallback.", error);
    }

    for (const [id, solver] of Object.entries(solvers)) {
      solverSelect.value = id;
      const solution = backendResults?.[id] ?? solveCurrentMaze(maze);
      rows.push({
        id,
        label: solver.label,
        explored: solution.found ? solution.exploredCount : "-",
        path: solution.found ? solution.distance : "-",
        time: solution.found ? `${solution.timeMs.toFixed(2)} ms` : "-",
        cells: new Set(solution.explored.map(key)),
        color: solver.explored.replace(/0\.\d+\)/, "0.72)"),
      });
    }

    solverSelect.value = previousSolver;
    try {
      maze.solution = await solveCurrentMazeWithBackend(maze);
    } catch (error) {
      console.warn("Python backend unavailable; using browser fallback.", error);
      maze.solution = solveCurrentMaze(maze);
    }
    maze.compareOverlay = rows.map((row) => ({ label: row.label, cells: row.cells, color: row.color }));
    compareOverlayToggle.checked = true;
    updateMetrics();
    compareBody.innerHTML = rows
      .map(
        (row) =>
          `<tr><td>${row.label}</td><td>${row.explored}</td><td>${row.path}</td><td>${row.time}</td></tr>`,
      )
      .join("");
    drawMaze();
    statusText.textContent = "Compared all solvers on the current maze.";
  } catch (error) {
    console.error(error);
    compareBody.innerHTML = `<tr><td colspan="4">Compare failed</td></tr>`;
    statusText.textContent = "Compare failed. Try generating a new maze.";
  } finally {
    solverSelect.value = previousSolver;
    compareButton.disabled = false;
  }
}

function exportMazeImage() {
  const link = document.createElement("a");
  link.download = `maze-${seedInput.value || "export"}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function togglePause() {
  if (!solverPlayback) return;
  solverPlayback.paused = !solverPlayback.paused;
  pauseButton.textContent = solverPlayback.paused ? "Resume" : "Pause";
  if (!solverPlayback.paused) advancePlayback(false);
}

function stepSolver() {
  if (!solverPlayback) {
    animateSolution();
    clearTimeout(animationTimer);
    if (solverPlayback) {
      solverPlayback.paused = true;
      pauseButton.textContent = "Resume";
    }
    return;
  }
  solverPlayback.paused = true;
  pauseButton.textContent = "Resume";
  advancePlayback(true);
}

function refreshSolverDescription() {
  const solver = solvers[solverSelect.value] ?? solvers.bfs;
  solverDescription.textContent = solver.description;
}

function activateTab(tabName) {
  for (const button of tabButtons) {
    button.classList.toggle("active", button.dataset.tab === tabName);
  }
  for (const panel of tabPanels) {
    panel.classList.toggle("active", panel.dataset.panel === tabName);
  }
}

function drawCarvedTrail() {
  if (!maze.carvedTrail?.length) return;
  const cell = canvas.width / maze.grid.length;

  maze.carvedTrail.forEach((cellPos, index) => {
    const alpha = (index + 1) / maze.carvedTrail.length;
    const x = cellPos.c * cell;
    const y = cellPos.r * cell;
    ctx.fillStyle = `rgba(246, 200, 76, ${0.08 + alpha * 0.42})`;
    ctx.fillRect(x + cell * 0.12, y + cell * 0.12, cell * 0.76, cell * 0.76);
  });

  const head = maze.carvedTrail[maze.carvedTrail.length - 1];
  ctx.strokeStyle = palette.carved;
  ctx.lineWidth = Math.max(2, cell * 0.1);
  ctx.strokeRect(head.c * cell + cell * 0.12, head.r * cell + cell * 0.12, cell * 0.76, cell * 0.76);
}

function drawMarker(cellPos, color, label) {
  const cell = canvas.width / maze.grid.length;
  const x = cellPos.c * cell + cell / 2;
  const y = cellPos.r * cell + cell / 2;
  const width = Math.max(cell * 2.8, 42);
  const height = Math.max(cell * 1.15, 18);
  const left = Math.max(2, Math.min(canvas.width - width - 2, x - width / 2));
  const top = Math.max(2, Math.min(canvas.height - height - 2, y - height / 2));

  ctx.fillStyle = color;
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = "#000000";
  ctx.font = `900 ${Math.max(11, Math.min(14, height * 0.62))}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, left + width / 2, top + height / 2);
}

function animateSolution() {
  clearTimeout(animationTimer);
  solverPlayback = null;
  maze.carvedTrail = [];
  if (!maze.solution?.found) {
    statusText.textContent = "No safe path exists through this maze.";
    solveButton.disabled = true;
    return;
  }

  generateButton.disabled = true;
  solveButton.disabled = true;
  pauseButton.disabled = false;
  stepButton.disabled = false;
  maze.explored = new Set();
  maze.path = new Set();
  maze.frontier = new Set();
  maze.current = null;
  maze.parents = new Map();
  solverProgress.value = 0;
  pauseButton.textContent = "Pause";
  solverPlayback = { phase: "explore", traceIndex: 0, pathIndex: 0, paused: false };

  statusText.textContent = "Solving shortest safe route...";
  advancePlayback(false);
}

function applyTraceStep(step) {
  maze.current = step.current;
  maze.frontier = new Set(step.frontier.map(key));
  maze.parents = step.parents;
  maze.explored.add(key(step.current));
}

function advancePlayback(singleStep) {
  clearTimeout(animationTimer);
  if (!solverPlayback || !maze.solution?.found) return;

  if (solverPlayback.phase === "explore") {
    const trace = maze.solution.trace;
    const batch = singleStep ? 1 : Math.max(1, Math.floor(trace.length / 260));
    for (let i = 0; i < batch && solverPlayback.traceIndex < trace.length; i += 1) {
      applyTraceStep(trace[solverPlayback.traceIndex]);
      solverPlayback.traceIndex += 1;
    }
    solverProgress.value = trace.length
      ? Math.round((solverPlayback.traceIndex / trace.length) * 70)
      : 70;

    if (solverPlayback.traceIndex >= trace.length) {
      solverPlayback.phase = "path";
      maze.current = null;
      maze.frontier = new Set();
    }
  }

  if (solverPlayback.phase === "path") {
    const path = maze.solution.path;
    const batch = singleStep ? 1 : Math.max(1, Math.floor(path.length / 220));
    for (let i = 0; i < batch && solverPlayback.pathIndex < path.length; i += 1) {
      maze.path.add(key(path[solverPlayback.pathIndex]));
      solverPlayback.pathIndex += 1;
    }
    solverProgress.value = path.length
      ? 70 + Math.round((solverPlayback.pathIndex / path.length) * 30)
      : 100;

    if (solverPlayback.pathIndex >= path.length) {
      finishPlayback();
      return;
    }
  }

  drawMaze();
  if (!singleStep && !solverPlayback.paused) {
    animationTimer = setTimeout(() => advancePlayback(false), animationDelay(28));
  }
}

function finishPlayback() {
  solverProgress.value = 100;
  updateMetrics();
  drawMaze();
  statusText.textContent = `Solved in ${maze.solution.distance} steps.`;
  generateButton.disabled = false;
  solveButton.disabled = false;
  pauseButton.disabled = true;
  stepButton.disabled = true;
  solverPlayback = null;
}

complexitySlider.addEventListener("input", () => {
  complexityValue.textContent = `${complexitySlider.value}%`;
});

speedSlider.addEventListener("input", () => {
  speedValue.textContent = `${speedSlider.value}%`;
});

algorithmSelect.addEventListener("change", () => {
  algorithmMetric.textContent = algorithms[algorithmSelect.value]?.label ?? "Prim's";
});

solverSelect.addEventListener("change", async () => {
  solverMetric.textContent = solvers[solverSelect.value]?.label ?? "BFS";
  refreshSolverDescription();
  if (!maze?.start || !maze?.exit) return;
  try {
    maze.solution = await solveCurrentMazeWithBackend(maze);
    statusText.textContent = "Solution recomputed by Python backend.";
  } catch (error) {
    console.warn("Python backend unavailable; using browser fallback.", error);
    maze.solution = solveCurrentMaze(maze);
    statusText.textContent = "Solution recomputed in browser fallback.";
  }
  maze.explored = new Set();
  maze.path = new Set();
  maze.frontier = new Set();
  maze.current = null;
  maze.parents = new Map();
  solverProgress.value = 0;
  updateMetrics();
  solveButton.disabled = !maze.solution?.found;
  drawMaze();
});

for (const toggle of [
  frontierToggle,
  currentToggle,
  arrowsToggle,
  heatmapToggle,
  heuristicToggle,
  compareOverlayToggle,
]) {
  toggle.addEventListener("change", drawMaze);
}

for (const button of tabButtons) {
  button.addEventListener("click", () => activateTab(button.dataset.tab));
}

generateButton.addEventListener("click", buildMaze);
solveButton.addEventListener("click", animateSolution);
resetButton.addEventListener("click", resetSolutionView);
compareButton.addEventListener("click", compareSolvers);
pauseButton.addEventListener("click", togglePause);
stepButton.addEventListener("click", stepSolver);
exportButton.addEventListener("click", exportMazeImage);

pauseButton.disabled = true;
stepButton.disabled = true;
refreshSolverDescription();
buildMaze();
