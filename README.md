# Maze generation and pathfinding visualizer

**Status — In progress**

All five solvers found the exit on a maze generated with Prim’s algorithm using seed `maze-001` at 55% complexity. At the same settings, the Python backend raises an `IndexError` with Kruskal’s and binary tree generation. Maze generation still needs a fix for these cases.

Generate a maze, watch a solver explore it, and compare how different algorithms reach the exit. The browser draws the search as it happens. **Backend View** shows the steps that the Python server takes to generate and solve the maze.

## Run locally

From the repository root, install the dependencies in a Python 3 environment and start the server.

```bash
python3 -m pip install -r requirements.txt
python3 -m uvicorn app:app --reload
```

Open [the maze](http://127.0.0.1:8000/) and generate a layout. Try breadth-first search, then use **Compare Solvers** to see how the other solvers explore the same maze. Open [Backend View](http://127.0.0.1:8000/backend) to follow the live trace.

## Algorithms

| Task | Choices |
| --- | --- |
| Generate a maze | Randomized Prim’s, recursive backtracking, randomized Kruskal’s, binary tree, Sidewinder |
| Solve a maze | Breadth-first search, depth-first search, Dijkstra’s algorithm, A*, greedy best-first search |

## How it works

- [app.py](app.py) uses **Python**, **FastAPI** and **Pydantic** to validate requests, generate mazes, solve them and return comparison data. **Uvicorn** serves the app.
- [main.js](main.js) uses **JavaScript** and **HTML Canvas** to animate explored cells and draw the final route. **HTML** and **CSS** define the controls and layout.
- [backend.js](backend.js) receives server-sent events through **EventSource** so you can follow generation and search step by step.
