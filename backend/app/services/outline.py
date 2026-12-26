"""Smooth outline of a map's floor, traced around the grid cells where players were logged.

Pure geometry, no database: cells in, closed loops or an SVG path out. The outline is the project's own
drawing of the match data (docs/METHODOLOGY.md, section 5), so no game art is needed.
"""
from __future__ import annotations

from collections.abc import Iterable
from math import hypot

import numpy as np

Point = tuple[float, float]
Loop = list[Point]

STEPS = 4  # raster steps per cell
MARGIN = 3  # empty cells around the grid, so that every outline closes
MIN_ISLAND = 14  # smaller groups of cells are noise, such as positions logged during a jump
MIN_HOLE = 6  # smaller gaps are places where nobody happened to be logged
MIN_AREA = 8  # cells: loops that are left with less after smoothing say nothing about the map
SIGMA = 0.7  # smoothing in cells: rounds the steps of the grid and keeps the corners of a room
TOLERANCE = 0.1  # cells: how far a simplified line may move away from the traced one
LONG_SIDE = 1000  # drawing units

# Where the outline crosses a square of four raster points, by the points inside the floor
# (top left 1, top right 2, bottom right 4, bottom left 8). Sides: 0 top, 1 right, 2 bottom, 3 left.
# The direction always keeps the floor on the same side, so the pieces can be chained.
CROSSINGS = {
    1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 5: [(3, 0), (1, 2)], 6: [(0, 2)], 7: [(3, 2)],
    8: [(2, 3)], 9: [(2, 0)], 10: [(0, 1), (2, 3)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)],
}


def trace(cells: Iterable[tuple[int, int]]) -> list[Loop]:
    """Closed loops of (column, row) points around the given (row, column) cells. A hole is a loop as well."""
    cells = list(cells)
    if not cells:
        return []
    grid = np.zeros([max(axis) + 1 + 2 * MARGIN for axis in zip(*cells, strict=True)], dtype=bool)
    for row, col in cells:
        grid[row + MARGIN, col + MARGIN] = True
    _flip_small(grid, True, MIN_ISLAND)
    _flip_small(grid, False, MIN_HOLE)
    field = _blur(np.kron(grid, np.ones((STEPS, STEPS))), SIGMA * STEPS)
    loops = []
    for loop in _contours(field):
        half = len(loop) // 2  # a closed line has no ends to hold on to, so it is simplified in two halves
        points = _simplify(loop[: half + 1])[:-1] + _simplify([*loop[half:], loop[0]])[:-1]
        cell_points = [((x + 0.5) / STEPS - MARGIN, (y + 0.5) / STEPS - MARGIN) for x, y in points]
        if abs(area(cell_points)) >= MIN_AREA:
            loops.append(cell_points)
    return loops


def area(loop: Loop) -> float:
    """Signed area: a hole has the other sign than the floor around it."""
    return 0.5 * sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(loop, [*loop[1:], loop[0]], strict=True))


def svg(loops: list[Loop]) -> dict:
    """The loops as one SVG path (fill rule even-odd), with the longer side LONG_SIDE units long.

    World rows count upwards and SVG counts downwards, so the drawing is turned over: `left` and `top` are
    the cell coordinates of its upper left corner, and `scale` is the number of units per cell.
    """
    xs = [x for loop in loops for x, _ in loop]
    ys = [y for loop in loops for _, y in loop]
    left, top = min(xs), max(ys)
    scale = LONG_SIDE / max(max(xs) - left, top - min(ys))
    path = "".join("M" + "L".join(f"{round((x - left) * scale)} {round((top - y) * scale)}" for x, y in loop) + "Z" for loop in loops)
    return {"path": path, "width": round((max(xs) - left) * scale), "height": round((top - min(ys)) * scale),
            "left": left, "top": top, "scale": scale}


def _flip_small(grid: np.ndarray, value: bool, minimum: int) -> None:
    """Turns connected groups of fewer than `minimum` cells into their surroundings. Floor also connects diagonally."""
    steps = [(0, 1), (1, 0), (0, -1), (-1, 0)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if value else [])
    left = {(int(r), int(c)) for r, c in np.argwhere(grid == value)}
    while left:
        group = [left.pop()]
        for r, c in group:  # the list grows while it is read
            for near in ((r + dr, c + dc) for dr, dc in steps):
                if near in left:
                    left.remove(near)
                    group.append(near)
        if len(group) < minimum:
            for cell in group:
                grid[cell] = not value


def _blur(field: np.ndarray, sigma: float) -> np.ndarray:
    reach = int(3 * sigma) + 1
    kernel = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)
    kernel /= kernel.sum()
    for axis in (0, 1):
        field = np.apply_along_axis(np.convolve, axis, field, kernel, mode="same")
    return field


def _contours(field: np.ndarray, level: float = 0.5) -> list[Loop]:
    """Marching squares: closed lines along which the field has the value `level`."""
    inside = field > level
    case = inside[:-1, :-1] * 1 + inside[:-1, 1:] * 2 + inside[1:, 1:] * 4 + inside[1:, :-1] * 8
    following: dict[tuple[int, int, int], tuple[int, int, int]] = {}
    for y, x in np.argwhere((case > 0) & (case < 15)).tolist():
        # A side of a square has one name, from whichever square it is seen: (row, column, 0 along the row or 1 down).
        sides = [(y, x, 0), (y, x + 1, 1), (y + 1, x, 0), (y, x, 1)]
        for start, end in CROSSINGS[int(case[y, x])]:
            following[sides[start]] = sides[end]

    def crossing(side: tuple[int, int, int]) -> Point:
        y, x, down = side
        a, b = field[y, x], field[y + down, x + 1 - down]
        t = float((level - a) / (b - a))
        return x + (1 - down) * t, y + down * t

    loops = []
    while following:
        loop, side = [], next(iter(following))
        while side in following:
            loop.append(crossing(side))
            side = following.pop(side)
        loops.append(loop)
    return loops


def _simplify(line: Loop) -> Loop:
    """Ramer-Douglas-Peucker: leaves out points that lie almost on the line between their neighbours."""
    keep = {0, len(line) - 1}
    todo = [(0, len(line) - 1)]
    while todo:
        first, last = todo.pop()
        (x1, y1), (x2, y2) = line[first], line[last]
        length = hypot(x2 - x1, y2 - y1) or 1e-9
        far, index = 0.0, first
        for i in range(first + 1, last):
            x, y = line[i]
            distance = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length
            if distance > far:
                far, index = distance, i
        if far > TOLERANCE * STEPS:
            keep.add(index)
            todo += [(first, index), (index, last)]
    return [line[i] for i in sorted(keep)]
