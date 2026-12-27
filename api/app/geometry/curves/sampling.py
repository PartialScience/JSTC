"""
Parameter-sampling helpers shared by the closed-form curves.
"""
import math


def uniform_params_with_includes(
    t_min: float, t_max: float, max_step: float, include: tuple[float, ...]
) -> tuple[float, ...]:
    """Uniform subdivision of [t_min, t_max] at or below ``max_step``, with
    the ``include`` values inserted exactly.

    Grid points near an include value yield to it, so no sliver segments
    appear; include values outside the open interval are ignored.
    """
    span = t_max - t_min
    n = max(1, math.ceil(span / max_step))
    grid = [t_min + span * i / n for i in range(n + 1)]
    # (span * i) / n can drift a ulp off span at i == n; the contract
    # requires samples to span the domain EXACTLY.
    grid[0] = t_min
    grid[-1] = t_max
    interior = sorted(t for t in set(include) if t_min < t < t_max)
    if interior:
        step = span / n
        kept = [
            g for g in grid[1:-1]
            if all(abs(g - t) > 0.25 * step for t in interior)
        ]
        grid = sorted([t_min, *kept, *interior, t_max])
    return tuple(grid)
