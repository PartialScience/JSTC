"""
Axis-aligned elliptical arc, parameterized by eccentric angle.
"""
import math
from dataclasses import dataclass

from scipy.optimize import brentq
from scipy.special import ellipeinc

from app.geometry.curves.base import ParametricCurve
from app.geometry.curves.sampling import uniform_params_with_includes

# Seeds per full turn for the closest-point search. The squared distance
# from a point to an ellipse has at most two local minima per turn, so this
# resolves their basins with a wide margin.
_CLOSEST_SEEDS_PER_TURN = 64


@dataclass(frozen=True)
class EllipticalArc(ParametricCurve):
    """A counter-clockwise arc of an axis-aligned ellipse.

    The parameter t is the ECCENTRIC ANGLE, running from ``angle_start`` to
    ``angle_end``: the point at t is
    (center_x + semi_axis_x * cos t, center_y + semi_axis_y * sin t).
    The eccentric angle is not arc length, so this is a plain
    ParametricCurve: it describes region boundaries, never a winding
    centerline. Every quantity is closed-form (arc length through the
    incomplete elliptic integral of the second kind).
    """

    center: tuple[float, float]
    semi_axis_x: float
    semi_axis_y: float
    angle_start: float
    angle_end: float

    def __post_init__(self):
        if self.semi_axis_x <= 0 or self.semi_axis_y <= 0:
            raise ValueError(
                "Semi-axes must be positive, got "
                f"{self.semi_axis_x} and {self.semi_axis_y}"
            )
        if self.angle_end <= self.angle_start:
            raise ValueError("angle_end must exceed angle_start")
        if self.angle_end - self.angle_start > 2 * math.pi + 1e-12:
            raise ValueError(
                f"Sweep {self.angle_end - self.angle_start} exceeds a full ellipse"
            )

    @property
    def t_min(self) -> float:
        return self.angle_start

    @property
    def t_max(self) -> float:
        return self.angle_end

    # -- geometry ----------------------------------------------------------------

    def point_at(self, t: float) -> tuple[float, float]:
        return (
            self.center[0] + self.semi_axis_x * math.cos(t),
            self.center[1] + self.semi_axis_y * math.sin(t),
        )

    def derivative_at(self, t: float) -> tuple[float, float]:
        return (-self.semi_axis_x * math.sin(t), self.semi_axis_y * math.cos(t))

    def curvature_at(self, t: float) -> float:
        """Positive everywhere: the arc is CCW, so its left normal points
        into the ellipse."""
        dx, dy = self.derivative_at(t)
        return self.semi_axis_x * self.semi_axis_y / (dx * dx + dy * dy) ** 1.5

    def arc_length_between(self, t1: float, t2: float) -> float:
        """Exact arc length: the speed is sqrt(a^2 sin^2 t + b^2 cos^2 t),
        whose integral is an incomplete elliptic integral of the second
        kind once the larger semi-axis is factored out (keeping the
        parameter m in [0, 1))."""
        a, b = self.semi_axis_x, self.semi_axis_y
        if b >= a:
            m = 1.0 - (a / b) ** 2
            return b * (ellipeinc(t2, m) - ellipeinc(t1, m))
        # With a the larger axis the same form holds in the shifted angle
        # t - pi/2, which swaps the roles of sin and cos.
        m = 1.0 - (b / a) ** 2
        shift = math.pi / 2
        return a * (ellipeinc(t2 - shift, m) - ellipeinc(t1 - shift, m))

    def closest_parameter_in_range(
        self, point: tuple[float, float], t1: float, t2: float
    ) -> float:
        """Global closest parameter on [t1, t2].

        Seeds the squared distance on a uniform grid fine enough to
        separate its basins, then polishes the best seed to machine
        precision by root-finding the distance derivative inside the
        bracket of its two neighbors. A best seed without a sign-changing
        bracket is a range endpoint that is itself the minimizer.
        """
        px = point[0] - self.center[0]
        py = point[1] - self.center[1]
        a, b = self.semi_axis_x, self.semi_axis_y

        def distance_sq(t: float) -> float:
            return (a * math.cos(t) - px) ** 2 + (b * math.sin(t) - py) ** 2

        def half_derivative(t: float) -> float:
            c, s = math.cos(t), math.sin(t)
            return -(a * c - px) * a * s + (b * s - py) * b * c

        n = max(4, math.ceil(_CLOSEST_SEEDS_PER_TURN * (t2 - t1) / (2 * math.pi)))
        seeds = [t1 + (t2 - t1) * i / n for i in range(n)] + [t2]
        best = min(range(n + 1), key=lambda i: distance_sq(seeds[i]))
        lo = seeds[max(best - 1, 0)]
        hi = seeds[min(best + 1, n)]
        d_lo, d_hi = half_derivative(lo), half_derivative(hi)
        if d_lo < 0.0 < d_hi:
            return brentq(half_derivative, lo, hi, xtol=1e-15)
        return seeds[best]

    # -- sampling ----------------------------------------------------------------

    def sample_params(
        self,
        max_chord_error: float,
        include: tuple[float, ...] = (),
    ) -> tuple[float, ...]:
        """Uniform eccentric-angle sampling within the chord tolerance.

        A chord over a parameter step h deviates from the curve by at most
        h^2 / 8 * max|C''|, and |C''| <= max(a, b) on an ellipse. The step
        is capped at pi/4 so even sloppy tolerances keep polygons sane.
        Uniform eccentric-angle steps are naturally shortest (in arc
        length) at the ends of the major axis, where the curvature peaks.
        """
        longest = max(self.semi_axis_x, self.semi_axis_y)
        step = min(math.sqrt(8.0 * max_chord_error / longest), math.pi / 4)
        return uniform_params_with_includes(self.t_min, self.t_max, step, include)

    def canonical(self) -> tuple:
        return (
            "elliptical-arc",
            tuple(self.center),
            self.semi_axis_x,
            self.semi_axis_y,
            self.angle_start,
            self.angle_end,
        )
