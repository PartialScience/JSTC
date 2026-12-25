"""
Unit tests for the EllipticalArc parametric curve (t is the eccentric angle).
"""
import math

import pytest
from scipy.integrate import quad

from app.geometry.curves.circular_arc import CircularArc
from app.geometry.curves.elliptical_arc import EllipticalArc


# ---------------------------------------------------------------------------
# Instances registered into the universal curve property tests
# (see tests/geometry/curves/conftest.py)
# ---------------------------------------------------------------------------

ELLIPTICAL_ARC_INSTANCES = [
    pytest.param(
        EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, 2 * math.pi),
        id="wide-full-ellipse",
    ),
    pytest.param(
        EllipticalArc((0.0, 1.2), 0.1, 0.25, 0.0, 2 * math.pi),
        id="prolate-spheroid-section",
    ),
    pytest.param(
        EllipticalArc((3.0, -2.0), 1.5, 0.5, math.pi / 6, math.pi),
        id="partial-arc",
    ),
    pytest.param(
        EllipticalArc((1.0, 1.0), 2.0, 2.0, 0.0, 2 * math.pi),
        id="circular-limit",
    ),
]


def _numeric_length(arc: EllipticalArc, t1: float, t2: float) -> float:
    speed = lambda t: math.hypot(*arc.derivative_at(t))  # noqa: E731
    return quad(speed, t1, t2, epsabs=1e-13, epsrel=1e-13)[0]


class TestConstruction:
    @pytest.mark.parametrize("a, b", [(0.0, 1.0), (1.0, 0.0), (-1.0, 1.0)])
    def test_rejects_non_positive_semi_axes(self, a, b):
        with pytest.raises(ValueError, match="Semi-axes"):
            EllipticalArc((0, 0), a, b, 0.0, 1.0)

    def test_rejects_non_increasing_range(self):
        with pytest.raises(ValueError):
            EllipticalArc((0, 0), 1.0, 2.0, 1.0, 1.0)
        with pytest.raises(ValueError):
            EllipticalArc((0, 0), 1.0, 2.0, 1.0, 0.5)

    def test_rejects_sweep_beyond_full_ellipse(self):
        with pytest.raises(ValueError):
            EllipticalArc((0, 0), 1.0, 2.0, 0.0, 3 * math.pi)

    def test_structural_equality(self):
        a = EllipticalArc((0, 0), 2.0, 1.0, 0.0, math.pi)
        b = EllipticalArc((0, 0), 2.0, 1.0, 0.0, math.pi)
        assert a == b
        assert hash(a) == hash(b)


class TestGeometry:
    def test_points_satisfy_the_ellipse_equation(self):
        arc = EllipticalArc((1.0, 2.0), 3.0, 0.5, 0.0, 2 * math.pi)
        for i in range(32):
            x, y = arc.point_at(arc.t_max * i / 32)
            assert ((x - 1.0) / 3.0) ** 2 + ((y - 2.0) / 0.5) ** 2 == pytest.approx(1.0)

    def test_axis_extremes(self):
        arc = EllipticalArc((1.0, 2.0), 3.0, 0.5, 0.0, 2 * math.pi)
        assert arc.point_at(0.0) == pytest.approx((4.0, 2.0))
        assert arc.point_at(math.pi / 2) == pytest.approx((1.0, 2.5))
        assert arc.point_at(math.pi) == pytest.approx((-2.0, 2.0))

    def test_derivative_matches_finite_difference(self):
        arc = EllipticalArc((1.0, 2.0), 3.0, 0.5, 0.0, 2 * math.pi)
        h = 1e-6
        for t in (0.3, 1.7, 4.0):
            (x0, y0), (x1, y1) = arc.point_at(t - h), arc.point_at(t + h)
            assert arc.derivative_at(t) == pytest.approx(
                ((x1 - x0) / (2 * h), (y1 - y0) / (2 * h)), abs=1e-8
            )

    def test_curvature_at_the_vertices(self):
        """Curvature is a/b^2 at the ends of the x axis and b/a^2 at the
        ends of the y axis, positive for the CCW traversal."""
        arc = EllipticalArc((0.0, 0.0), 3.0, 0.5, 0.0, 2 * math.pi)
        assert arc.curvature_at(0.0) == pytest.approx(3.0 / 0.25)
        assert arc.curvature_at(math.pi / 2) == pytest.approx(0.5 / 9.0)

    def test_circular_limit_matches_circular_arc(self):
        ellipse = EllipticalArc((1.0, -1.0), 2.0, 2.0, 0.0, math.pi)
        circle = CircularArc((1.0, -1.0), 2.0, 0.0, math.pi)
        for i in range(9):
            angle = math.pi * i / 8
            assert ellipse.point_at(angle) == pytest.approx(circle.point_at(2.0 * angle))
            assert ellipse.curvature_at(angle) == pytest.approx(0.5)
        assert ellipse.arc_length_between(0.0, math.pi) == pytest.approx(circle.length)


class TestArcLength:
    @pytest.mark.parametrize("a, b", [(2.0, 1.0), (1.0, 2.0), (0.1, 5.0), (5.0, 0.1)])
    def test_matches_quadrature(self, a, b):
        arc = EllipticalArc((0.0, 0.0), a, b, 0.0, 2 * math.pi)
        for t1, t2 in ((0.0, 2 * math.pi), (0.4, 1.1), (1.0, 5.5), (3.0, 3.2)):
            assert arc.arc_length_between(t1, t2) == pytest.approx(
                _numeric_length(arc, t1, t2), rel=1e-10
            )

    def test_additive_and_antisymmetric(self):
        arc = EllipticalArc((0.0, 0.0), 2.0, 0.7, 0.0, 2 * math.pi)
        whole = arc.arc_length_between(0.5, 4.0)
        assert arc.arc_length_between(0.5, 2.0) + arc.arc_length_between(2.0, 4.0) == (
            pytest.approx(whole)
        )
        assert arc.arc_length_between(4.0, 0.5) == pytest.approx(-whole)


class TestClosestParameter:
    @pytest.mark.parametrize("t", [0.0, 0.3, 1.5707, 2.9, 4.4, 6.0])
    def test_recovers_parameter_of_point_along_the_normal(self, t):
        """A point pushed out along the outward normal projects back to
        the parameter it left from."""
        arc = EllipticalArc((1.0, 2.0), 3.0, 0.5, 0.0, 2 * math.pi)
        x, y = arc.point_at(t)
        dx, dy = arc.derivative_at(t)
        speed = math.hypot(dx, dy)
        outside = (x + 0.2 * dy / speed, y - 0.2 * dx / speed)
        assert arc.closest_parameter(outside) == pytest.approx(t, abs=1e-9)
        assert arc.distance_to_curve(outside) == pytest.approx(0.2, abs=1e-9)

    def test_picks_the_global_minimum_of_two_local_ones(self):
        """Just right of center on the long axis of a flat ellipse, the
        near sides are the two local minima's competitors; the top/bottom
        (distance ~b) must beat the right end (distance ~a)."""
        arc = EllipticalArc((0.0, 0.0), 5.0, 1.0, 0.0, 2 * math.pi)
        t = arc.closest_parameter((0.5, 0.2))
        x, y = arc.point_at(t)
        assert y > 0.9
        assert arc.distance_to_curve((0.5, 0.2)) < 0.81

    def test_restricted_range_falls_back_to_the_nearer_endpoint(self):
        arc = EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, 2 * math.pi)
        # The unrestricted minimizer is at t = pi (the point (-2, 0))
        assert arc.closest_parameter_in_range((-3.0, 0.0), 0.0, 1.0) == pytest.approx(1.0)
        assert arc.closest_parameter_in_range((-3.0, 0.0), 4.0, 6.0) == pytest.approx(4.0)


class TestSampling:
    @pytest.mark.parametrize("a, b", [(2.0, 1.0), (0.2, 3.0), (1.0, 1.0)])
    @pytest.mark.parametrize("tol", [1e-2, 1e-4])
    def test_chord_error_within_tolerance(self, a, b, tol):
        arc = EllipticalArc((0.0, 0.0), a, b, 0.0, 2 * math.pi)
        params = arc.sample_params(tol)
        assert params[0] == arc.t_min and params[-1] == arc.t_max
        for t0, t1 in zip(params, params[1:]):
            (x0, y0), (x1, y1) = arc.point_at(t0), arc.point_at(t1)
            chord = math.hypot(x1 - x0, y1 - y0)
            for k in range(1, 8):
                x, y = arc.point_at(t0 + (t1 - t0) * k / 8)
                deviation = abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / chord
                assert deviation <= tol * (1 + 1e-9)

    def test_include_values_are_sampled_exactly(self):
        arc = EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, 2 * math.pi)
        params = arc.sample_params(1e-3, include=(1.2345, 4.0, 99.0))
        assert 1.2345 in params and 4.0 in params and 99.0 not in params
        assert list(params) == sorted(params)

    def test_sloppy_tolerance_still_yields_a_polygon(self):
        arc = EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, 2 * math.pi)
        assert len(arc.sample_params(100.0)) >= 9


class TestCanonical:
    def test_distinguishes_every_defining_parameter(self):
        base = EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, math.pi)
        variants = [
            EllipticalArc((0.1, 0.0), 2.0, 1.0, 0.0, math.pi),
            EllipticalArc((0.0, 0.0), 2.1, 1.0, 0.0, math.pi),
            EllipticalArc((0.0, 0.0), 2.0, 1.1, 0.0, math.pi),
            EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.1, math.pi),
            EllipticalArc((0.0, 0.0), 2.0, 1.0, 0.0, 3.0),
        ]
        assert all(v.canonical() != base.canonical() for v in variants)
