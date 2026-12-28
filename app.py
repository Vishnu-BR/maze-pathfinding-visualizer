from __future__ import annotations

import json
import heapq
import random
import time
from collections import deque
from pathlib import Path
from time import perf_counter
from typing import Callable

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel


WALL = 0
FLOOR = 1
ROOT = Path(__file__).parent

app = FastAPI(title="Maze Algorithm Backend")


class GenerateRequest(BaseModel):
    algorithm: str
    solver: str
    complexity: int
    seed: str


class SolveRequest(BaseModel):
    grid: list[list[int]]
    start: dict[str, int]
    exit: dict[str, int]
    solver: str
    include_trace: bool = True


class CompareRequest(BaseModel):
    grid: list[list[int]]
    start: dict[str, int]
    exit: dict[str, int]


def odd_size_from_complexity(value: int) -> int:
    size = 31 + round(((83 - 31) * value) / 100)
    return size + 1 if size % 2 == 0 else size


def cell_key(cell: dict[str, int]) -> str:
    return f"{cell['r']},{cell['c']}"


def key_to_cell(value: str) -> dict[str, int]:
    r, c = value.split(",")
    return {"r": int(r), "c": int(c)}


def neighbor_links(cell: dict[str, int], size: int) -> list[dict[str, int]]:
    r, c = cell["r"], cell["c"]
    links = [
        {"r": r - 2, "c": c, "wr": r - 1, "wc": c},
        {"r": r + 2, "c": c, "wr": r + 1, "wc": c},
        {"r": r, "c": c - 2, "wr": r, "wc": c - 1},
        {"r": r, "c": c + 2, "wr": r, "wc": c + 1},
    ]
    return [item for item in links if 0 < item["r"] < size - 1 and 0 < item["c"] < size - 1]


def floor_cells(grid: list[list[int]]) -> list[dict[str, int]]:
    cells = []
    for r in range(1, len(grid) - 1):
        for c in range(1, len(grid[r]) - 1):
            if grid[r][c] == FLOOR:
                cells.append({"r": r, "c": c})
    return cells


def plain_bfs_distances(grid: list[list[int]], start: dict[str, int]) -> dict[str, int]:
    queue = deque([start])
    distances = {cell_key(start): 0}
    dirs = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    while queue:
        cell = queue.popleft()
        base = distances[cell_key(cell)]
        for dr, dc in dirs:
            nxt = {"r": cell["r"] + dr, "c": cell["c"] + dc}
            if grid[nxt["r"]][nxt["c"]] != FLOOR or cell_key(nxt) in distances:
                continue
            distances[cell_key(nxt)] = base + 1
            queue.append(nxt)
    return distances


def choose_start_exit(grid: list[list[int]], rng: random.Random) -> tuple[dict[str, int], dict[str, int]]:
    edge_options = []
    size = len(grid)
    for c in range(1, size - 1, 2):
        if grid[1][c] == FLOOR:
            edge_options.append({"r": 0, "c": c})
        if grid[size - 2][c] == FLOOR:
            edge_options.append({"r": size - 1, "c": c})
    for r in range(1, size - 1, 2):
        if grid[r][1] == FLOOR:
            edge_options.append({"r": r, "c": 0})
        if grid[r][size - 2] == FLOOR:
            edge_options.append({"r": r, "c": size - 1})

    start = rng.choice(edge_options)
    grid[start["r"]][start["c"]] = FLOOR
    distances = plain_bfs_distances(grid, start)
    reachable = [
        {**cell, "distance": distances.get(cell_key(cell), -1)}
        for cell in floor_cells(grid)
    ]
    reachable = [cell for cell in reachable if cell["distance"] > 0]
    reachable.sort(key=lambda item: item["distance"], reverse=True)
    farthest = reachable[: max(8, len(reachable) // 5)]
    exit_cell = rng.choice(farthest)
    return start, {"r": exit_cell["r"], "c": exit_cell["c"]}


def prim(size: int, rng: random.Random) -> tuple[list[list[int]], list[dict]]:
    grid = [[WALL for _ in range(size)] for _ in range(size)]
    frontiers: list[dict[str, int]] = []
    frontier_keys: set[str] = set()
    operations = []
    start = {"r": 1 + rng.randrange((size - 1) // 2) * 2, "c": 1 + rng.randrange((size - 1) // 2) * 2}
    grid[start["r"]][start["c"]] = FLOOR
    operations.append({"cells": [start], "head": start})

    def add_frontiers(cell: dict[str, int]) -> None:
        for nxt in neighbor_links(cell, size):
            nxt_key = cell_key(nxt)
            if grid[nxt["r"]][nxt["c"]] == WALL and nxt_key not in frontier_keys:
                frontiers.append({"r": nxt["r"], "c": nxt["c"]})
                frontier_keys.add(nxt_key)

    add_frontiers(start)
    while frontiers:
        frontier = frontiers.pop(rng.randrange(len(frontiers)))
        frontier_keys.discard(cell_key(frontier))
        carved = [cell for cell in neighbor_links(frontier, size) if grid[cell["r"]][cell["c"]] == FLOOR]
        if not carved:
            continue
        neighbor = rng.choice(carved)
        wall = {
            "r": frontier["r"] + (1 if neighbor["r"] > frontier["r"] else -1 if neighbor["r"] < frontier["r"] else 0),
            "c": frontier["c"] + (1 if neighbor["c"] > frontier["c"] else -1 if neighbor["c"] < frontier["c"] else 0),
        }
        grid[wall["r"]][wall["c"]] = FLOOR
        grid[frontier["r"]][frontier["c"]] = FLOOR
        add_frontiers(frontier)
        operations.append({"cells": [wall, frontier], "head": frontier})
    return grid, operations


def backtracker(size: int, rng: random.Random) -> tuple[list[list[int]], list[dict]]:
    grid = [[WALL for _ in range(size)] for _ in range(size)]
    operations = []
    stack = [{"r": 1, "c": 1}]
    grid[1][1] = FLOOR
    operations.append({"cells": [{"r": 1, "c": 1}], "head": {"r": 1, "c": 1}})
    while stack:
        current = stack[-1]
        neighbors = [cell for cell in neighbor_links(current, size) if grid[cell["r"]][cell["c"]] == WALL]
        rng.shuffle(neighbors)
        if not neighbors:
            stack.pop()
            continue
        nxt = neighbors[0]
        wall = {"r": nxt["wr"], "c": nxt["wc"]}
        cell = {"r": nxt["r"], "c": nxt["c"]}
        grid[wall["r"]][wall["c"]] = FLOOR
        grid[cell["r"]][cell["c"]] = FLOOR
        operations.append({"cells": [wall, cell], "head": cell})
        stack.append(cell)
    return grid, operations


def kruskal(size: int, rng: random.Random) -> tuple[list[list[int]], list[dict]]:
    grid = [[WALL for _ in range(size)] for _ in range(size)]
    operations = []
    parent: dict[str, str] = {}
    edges = []

    def find(value: str) -> str:
        while parent[value] != value:
            parent[value] = parent[parent[value]]
            value = parent[value]
        return value

    def union(a: str, b: str) -> bool:
        root_a, root_b = find(a), find(b)
        if root_a == root_b:
            return False
        parent[root_b] = root_a
        return True

    for r in range(1, size - 1, 2):
        for c in range(1, size - 1, 2):
            cell = {"r": r, "c": c}
            grid[r][c] = FLOOR
            parent[cell_key(cell)] = cell_key(cell)
            operations.append({"cells": [cell], "head": cell})
            if r + 2 < size - 1:
                edges.append((cell, {"r": r + 2, "c": c}, {"r": r + 1, "c": c}))
            if c + 2 < size - 1:
                edges.append((cell, {"r": r, "c": c + 2}, {"r": r, "c": c + 1}))
    rng.shuffle(edges)
    for a, b, wall in edges:
        if union(cell_key(a), cell_key(b)):
            grid[wall["r"]][wall["c"]] = FLOOR
            operations.append({"cells": [wall], "head": wall})
    return grid, operations


def binary_tree(size: int, rng: random.Random) -> tuple[list[list[int]], list[dict]]:
    grid = [[WALL for _ in range(size)] for _ in range(size)]
    operations = []
    for r in range(1, size - 1, 2):
        for c in range(1, size - 1, 2):
            cell = {"r": r, "c": c}
            grid[r][c] = FLOOR
            choices = []
            if r > 1:
                choices.append({"r": r - 1, "c": c})
            if c < size - 2:
                choices.append({"r": r, "c": c + 1})
            carved = [cell]
            if choices:
                wall = rng.choice(choices)
                grid[wall["r"]][wall["c"]] = FLOOR
                carved.append(wall)
            operations.append({"cells": carved, "head": cell})
    return grid, operations


def sidewinder(size: int, rng: random.Random) -> tuple[list[list[int]], list[dict]]:
    grid = [[WALL for _ in range(size)] for _ in range(size)]
    operations = []
    for r in range(1, size - 1, 2):
        run = []
        for c in range(1, size - 1, 2):
            cell = {"r": r, "c": c}
            grid[r][c] = FLOOR
            run.append(cell)
            at_east = c >= size - 2
            at_north = r == 1
            close_run = at_east or (not at_north and rng.random() < 0.5)
            carved = [cell]
            if close_run:
                member = rng.choice(run)
                if not at_north:
                    north = {"r": member["r"] - 1, "c": member["c"]}
                    grid[north["r"]][north["c"]] = FLOOR
                    carved.append(north)
                run = []
            else:
                east = {"r": r, "c": c + 1}
                grid[east["r"]][east["c"]] = FLOOR
                carved.append(east)
            operations.append({"cells": carved, "head": cell})
    return grid, operations


GENERATORS: dict[str, Callable[[int, random.Random], tuple[list[list[int]], list[dict]]]] = {
    "prim": prim,
    "backtracker": backtracker,
    "kruskal": kruskal,
    "binary-tree": binary_tree,
    "sidewinder": sidewinder,
}


def walkable_neighbors(grid: list[list[int]], cell: dict[str, int]) -> list[dict[str, int]]:
    result = []
    for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
        nxt = {"r": cell["r"] + dr, "c": cell["c"] + dc}
        if 0 <= nxt["r"] < len(grid) and 0 <= nxt["c"] < len(grid) and grid[nxt["r"]][nxt["c"]] != WALL:
            result.append(nxt)
    return result


def heuristic(a: dict[str, int], b: dict[str, int]) -> int:
    return abs(a["r"] - b["r"]) + abs(a["c"] - b["c"])


def trace_step(current: dict[str, int], frontier: list[dict[str, int]], parents: dict[str, str]) -> dict:
    return {"current": current, "frontier": frontier, "parents": list(parents.items())}


def reconstruct(exit_cell: dict[str, int], parents: dict[str, str], explored: list[dict[str, int]], distance: int | None, trace: list[dict], started: float) -> dict:
    if distance is None:
        return {"found": False, "explored": explored, "path": [], "distance": 0, "exploredCount": len(explored), "timeMs": (perf_counter() - started) * 1000, "trace": trace, "parents": list(parents.items())}
    path = []
    cursor = cell_key(exit_cell)
    while cursor:
        path.append(key_to_cell(cursor))
        cursor = parents.get(cursor)
    path.reverse()
    return {"found": True, "explored": explored, "path": path, "distance": distance, "exploredCount": len(explored), "timeMs": (perf_counter() - started) * 1000, "trace": trace, "parents": list(parents.items())}


def solve_bfs(grid: list[list[int]], start: dict[str, int], exit_cell: dict[str, int]) -> dict:
    started = perf_counter()
    queue = deque([start])
    dist = {cell_key(start): 0}
    parents: dict[str, str] = {}
    explored = []
    trace = []
    while queue:
        cell = queue.popleft()
        explored.append(cell)
        trace.append(trace_step(cell, list(queue), parents))
        if cell == exit_cell:
            break
        for nxt in walkable_neighbors(grid, cell):
            nxt_key = cell_key(nxt)
            if nxt_key in dist:
                continue
            dist[nxt_key] = dist[cell_key(cell)] + 1
            parents[nxt_key] = cell_key(cell)
            queue.append(nxt)
    return reconstruct(exit_cell, parents, explored, dist.get(cell_key(exit_cell)), trace, started)


def solve_dfs(grid: list[list[int]], start: dict[str, int], exit_cell: dict[str, int]) -> dict:
    started = perf_counter()
    stack = [start]
    visited = {cell_key(start)}
    depth = {cell_key(start): 0}
    parents: dict[str, str] = {}
    explored = []
    trace = []
    while stack:
        cell = stack.pop()
        explored.append(cell)
        trace.append(trace_step(cell, list(stack), parents))
        if cell == exit_cell:
            break
        for nxt in reversed(walkable_neighbors(grid, cell)):
            nxt_key = cell_key(nxt)
            if nxt_key in visited:
                continue
            visited.add(nxt_key)
            depth[nxt_key] = depth[cell_key(cell)] + 1
            parents[nxt_key] = cell_key(cell)
            stack.append(nxt)
    return reconstruct(exit_cell, parents, explored, depth.get(cell_key(exit_cell)), trace, started)


def solve_priority(grid: list[list[int]], start: dict[str, int], exit_cell: dict[str, int], priority_for: Callable[[int, dict[str, int]], int]) -> dict:
    started = perf_counter()
    counter = 0
    open_set = [(0, counter, start)]
    dist = {cell_key(start): 0}
    parents: dict[str, str] = {}
    closed = set()
    explored = []
    trace = []
    while open_set:
        _, _, cell = heapq.heappop(open_set)
        cell_id = cell_key(cell)
        if cell_id in closed:
            continue
        closed.add(cell_id)
        explored.append(cell)
        trace.append(trace_step(cell, [entry[2] for entry in open_set], parents))
        if cell == exit_cell:
            break
        for nxt in walkable_neighbors(grid, cell):
            nxt_key = cell_key(nxt)
            nxt_dist = dist[cell_id] + 1
            if nxt_key in dist and dist[nxt_key] <= nxt_dist:
                continue
            dist[nxt_key] = nxt_dist
            parents[nxt_key] = cell_id
            counter += 1
            heapq.heappush(open_set, (priority_for(nxt_dist, nxt), counter, nxt))
    return reconstruct(exit_cell, parents, explored, dist.get(cell_key(exit_cell)), trace, started)


def solve_maze(grid: list[list[int]], start: dict[str, int], exit_cell: dict[str, int], solver: str) -> dict:
    if solver == "dfs":
        return solve_dfs(grid, start, exit_cell)
    if solver == "dijkstra":
        return solve_priority(grid, start, exit_cell, lambda distance, _cell: distance)
    if solver == "astar":
        return solve_priority(grid, start, exit_cell, lambda distance, cell: distance + heuristic(cell, exit_cell))
    if solver == "greedy":
        return solve_priority(grid, start, exit_cell, lambda _distance, cell: heuristic(cell, exit_cell))
    return solve_bfs(grid, start, exit_cell)


def compact_solution(solution: dict) -> dict:
    return {
        "found": solution["found"],
        "distance": solution["distance"],
        "exploredCount": solution["exploredCount"],
        "timeMs": solution["timeMs"],
        "explored": solution["explored"],
    }


def stream_event(file_name: str, function_name: str, runtime: str, message: str, focus_offset: int = 0) -> str:
    payload = {
        "fileName": file_name,
        "functionName": function_name,
        "runtime": runtime,
        "message": message,
        "focusOffset": focus_offset,
    }
    return f"data: {json.dumps(payload)}\n\n"


def live_generate_events(algorithm: str, solver: str, complexity: int, seed: str):
    yield stream_event("app.py", "api_generate", "Request received", "FastAPI received a live generation request.", 1)
    time.sleep(0.35)
    yield stream_event("app.py", "odd_size_from_complexity", "Compute size", "Python converts complexity into an odd grid size.", 1)
    size = odd_size_from_complexity(complexity)
    time.sleep(0.35)
    yield stream_event("app.py", algorithm.replace("-", "_") if algorithm != "prim" else "prim", "Select generator", f"Python selects the {algorithm} generator.", 1)
    generator = GENERATORS.get(algorithm, prim)
    rng = random.Random(f"{seed}:{algorithm}:{complexity}")
    time.sleep(0.35)
    yield stream_event("app.py", generator.__name__, "Carve maze", "The generator builds the grid and records animation operations.", 10)
    grid, operations = generator(size, rng)
    time.sleep(0.35)
    yield stream_event("app.py", "choose_start_exit", "Choose endpoints", "Python places the start on an edge and chooses a far exit.", 4)
    start, exit_cell = choose_start_exit(grid, rng)
    time.sleep(0.35)
    yield stream_event("app.py", "solve_maze", "Pre-solve", "Python runs the selected solver to return a ready trace.", 1)
    solution = solve_maze(grid, start, exit_cell, solver)
    time.sleep(0.35)
    yield stream_event("app.py", "api_generate", "Return JSON", f"Generated {len(grid)}x{len(grid)} maze, {len(operations)} operations, path {solution['distance']} steps.", 8)
    yield "event: done\ndata: {}\n\n"


def live_solve_events(solver: str):
    rng = random.Random("live-solve-demo")
    yield stream_event("app.py", "prim", "Prepare demo maze", "Python creates a small maze for the live solver stream.", 1)
    grid, _operations = prim(31, rng)
    start, exit_cell = choose_start_exit(grid, rng)
    time.sleep(0.35)
    yield stream_event("app.py", "api_solve", "Request received", "FastAPI receives the live solve request.", 1)
    time.sleep(0.35)
    yield stream_event("app.py", "solve_maze", "Select solver", f"Python dispatches to {solver}.", 1)
    time.sleep(0.35)
    if solver == "dfs":
        yield stream_event("app.py", "solve_dfs", "Initialize stack", "DFS initializes stack, visited set, parent map, and trace list.", 2)
    elif solver in {"dijkstra", "astar", "greedy"}:
        yield stream_event("app.py", "solve_priority", "Initialize priority queue", "Priority search initializes open set, costs, parent map, and trace list.", 2)
    else:
        yield stream_event("app.py", "solve_bfs", "Initialize queue", "BFS initializes queue, distance map, parent map, and trace list.", 2)
    time.sleep(0.35)
    yield stream_event("app.py", "walkable_neighbors", "Scan neighbors", "Python filters legal corridor neighbors for the current cell.", 1)
    time.sleep(0.35)
    yield stream_event("app.py", "trace_step", "Capture trace", "Python snapshots current cell, frontier, and parent links.", 0)
    solution = solve_maze(grid, start, exit_cell, solver)
    time.sleep(0.35)
    yield stream_event("app.py", "reconstruct", "Reconstruct path", "Python follows parent links from exit back to start.", 8)
    time.sleep(0.35)
    yield stream_event("app.py", "api_solve", "Return JSON", f"Solved in {solution['distance']} steps after exploring {solution['exploredCount']} cells.", 1)
    yield "event: done\ndata: {}\n\n"


@app.post("/api/generate")
def api_generate(request: GenerateRequest) -> dict:
    generator = GENERATORS.get(request.algorithm)
    if generator is None:
        raise HTTPException(status_code=400, detail="Unknown generation algorithm")
    rng = random.Random(f"{request.seed}:{request.algorithm}:{request.complexity}")
    grid, operations = generator(odd_size_from_complexity(request.complexity), rng)
    start, exit_cell = choose_start_exit(grid, rng)
    solution = solve_maze(grid, start, exit_cell, request.solver)
    return {"grid": grid, "operations": operations, "start": start, "exit": exit_cell, "solution": solution}


@app.post("/api/solve")
def api_solve(request: SolveRequest) -> dict:
    solution = solve_maze(request.grid, request.start, request.exit, request.solver)
    return solution if request.include_trace else compact_solution(solution)


@app.post("/api/compare")
def api_compare(request: CompareRequest) -> dict:
    solvers = ["bfs", "dfs", "dijkstra", "astar", "greedy"]
    return {
        solver: compact_solution(solve_maze(request.grid, request.start, request.exit, solver))
        for solver in solvers
    }


@app.get("/api/live/generate")
def api_live_generate(algorithm: str = "prim", solver: str = "bfs", complexity: int = 35, seed: str = "live"):
    return StreamingResponse(
        live_generate_events(algorithm, solver, complexity, seed),
        media_type="text/event-stream",
    )


@app.get("/api/live/solve")
def api_live_solve(solver: str = "bfs"):
    return StreamingResponse(live_solve_events(solver), media_type="text/event-stream")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(ROOT / "index.html")


@app.get("/backend")
def backend() -> FileResponse:
    return FileResponse(ROOT / "backend.html")


app.mount("/", StaticFiles(directory=ROOT, html=True), name="static")
