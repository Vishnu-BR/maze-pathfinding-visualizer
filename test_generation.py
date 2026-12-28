import unittest

from app import FLOOR, WALL, GenerateRequest, api_generate, plain_bfs_distances


class MazeGenerationTests(unittest.TestCase):
    def test_distances_stop_at_each_edge(self):
        grid = [
            [WALL, FLOOR, WALL],
            [FLOOR, WALL, FLOOR],
            [WALL, FLOOR, WALL],
        ]
        for r, c in [(0, 1), (2, 1), (1, 0), (1, 2)]:
            with self.subTest(r=r, c=c):
                distances = plain_bfs_distances(grid, {"r": r, "c": c})
                self.assertEqual(distances, {f"{r},{c}": 0})

    def test_generate_from_edge_entrances(self):
        for algorithm in ("kruskal", "binary-tree"):
            with self.subTest(algorithm=algorithm):
                maze = api_generate(GenerateRequest(
                    algorithm=algorithm, solver="bfs", complexity=55, seed="maze-001"
                ))
                solution = maze["solution"]
                self.assertTrue(solution["found"])
                self.assertEqual(solution["path"][0], maze["start"])
                self.assertEqual(solution["path"][-1], maze["exit"])


if __name__ == "__main__":
    unittest.main()
