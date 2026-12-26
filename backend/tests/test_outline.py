"""The outline of a floor, on shapes whose size is known."""
import re

import pytest

from app.services.outline import LONG_SIDE, area, svg, trace


def block(rows, cols, start=(0, 0)):
    return {(start[0] + r, start[1] + c) for r in range(rows) for c in range(cols)}


def test_a_room_with_a_pillar_has_an_outer_line_and_a_hole():
    loops = trace(block(20, 30) - block(6, 6, (7, 12)))
    assert len(loops) == 2
    outer, hole = sorted((area(loop) for loop in loops), key=abs, reverse=True)
    assert outer * hole < 0  # they turn in opposite directions
    # Rounded corners and simplified lines cost a little of the area.
    assert abs(outer) == pytest.approx(600, abs=6) and abs(hole) == pytest.approx(36, abs=3)
    xs, ys = zip(*(point for loop in loops for point in loop), strict=True)
    assert (min(xs), max(xs), min(ys), max(ys)) == pytest.approx((0, 30, 0, 20), abs=0.2)


def test_noise_is_left_out_and_small_gaps_are_closed():
    room = block(20, 20)
    clean = trace(room)
    assert len(clean) == 1
    assert trace((room - {(10, 10), (4, 5)}) | block(2, 3, (30, 30))) == clean


def test_rooms_that_touch_only_at_a_corner_stay_closed_lines():
    loops = trace(block(12, 12) | block(12, 12, (12, 12)))
    assert sum(abs(area(loop)) for loop in loops) == pytest.approx(288, rel=0.03)
    assert all(len(loop) >= 4 for loop in loops)


def test_nothing_to_draw():
    assert trace([]) == [] and trace(block(2, 2)) == []


def test_the_drawing_is_turned_the_right_way_up():
    # A wide hall with a tower on its left end. World rows count upwards, so the tower must be at the top.
    drawing = svg(trace(block(10, 40) | block(20, 8, (10, 0))))
    assert drawing["width"] == LONG_SIDE and drawing["height"] == pytest.approx(750, abs=8)
    assert re.fullmatch(r"(M\d+ \d+(L\d+ \d+)+Z)+", drawing["path"])
    points = [tuple(map(int, p.split())) for p in re.findall(r"\d+ \d+", drawing["path"])]
    assert max(x for x, y in points if y < 400) < 250 and max(x for x, y in points if y > 600) >= LONG_SIDE - 1
    assert (drawing["left"], drawing["top"]) == pytest.approx((0, 30), abs=0.2)
    assert drawing["scale"] == pytest.approx(25, abs=0.3)
