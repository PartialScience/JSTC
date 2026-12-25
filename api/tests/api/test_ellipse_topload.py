"""
An ellipse topload through the full solve.

The ellipse reaches the FEM through the same boundary-loop -> mesh path as
every other shape, so the check is a physical identity rather than a
reference number: an ellipse with equal semi-axes IS a circle, and must
solve to the same coil. A genuinely flattened spheroid must then differ in
the direction electrostatics dictates.
"""
import copy
import json
from pathlib import Path

import pytest

from app.routers.simulation import analyze, compute_matrices
from app.schemas import AnalyzeRequest, MatricesRequest

# Repo-root-relative path to the fixture the frontend test imports.
# api/tests/api/<this file>  ->  parents[3] == repo root.
_FIXTURE_PATH = (
    Path(__file__).resolve().parents[3]
    / "frontend" / "src" / "javatc" / "__fixtures__" / "demoImport.json"
)
_BASE = json.loads(_FIXTURE_PATH.read_text())

# A sphere topload on the axis, clear of the winding's top end (z = 1.138 m).
_CENTER = [0.0, 1.30]
_RADIUS = 0.10


def _solve(shape):
    coil = copy.deepcopy(_BASE)
    coil["toploads"] = [{"material": "aluminum", "shape": shape}]
    bundle = compute_matrices(MatricesRequest.model_validate({"coil": coil}))
    response = analyze(
        AnalyzeRequest.model_validate({"coil": coil, "bundle": bundle.model_dump()})
    )
    return bundle, response.secondary


@pytest.fixture(scope="module")
def sphere_as_circle():
    return _solve({"kind": "circle", "center": _CENTER, "radius": _RADIUS})


@pytest.fixture(scope="module")
def sphere_as_ellipse():
    return _solve(
        {"kind": "ellipse", "center": _CENTER, "radius_r": _RADIUS, "radius_z": _RADIUS}
    )


@pytest.fixture(scope="module")
def oblate_spheroid():
    return _solve(
        {"kind": "ellipse", "center": _CENTER, "radius_r": _RADIUS, "radius_z": _RADIUS / 2}
    )


def test_round_ellipse_solves_like_the_circle(sphere_as_circle, sphere_as_ellipse):
    _, circle = sphere_as_circle
    _, ellipse = sphere_as_ellipse
    assert ellipse.resonant_frequency == pytest.approx(circle.resonant_frequency, rel=2e-3)
    assert ellipse.topload_effective_capacitance == pytest.approx(
        circle.topload_effective_capacitance, rel=5e-3
    )


def test_ellipse_and_circle_have_distinct_fingerprints(sphere_as_circle, sphere_as_ellipse):
    """Different shape descriptions must never share a cached bundle."""
    assert (
        sphere_as_circle[0].geometry_fingerprint
        != sphere_as_ellipse[0].geometry_fingerprint
    )


def test_semi_axes_enter_the_fingerprint(sphere_as_ellipse, oblate_spheroid):
    assert (
        sphere_as_ellipse[0].geometry_fingerprint
        != oblate_spheroid[0].geometry_fingerprint
    )


def test_flattening_the_spheroid_lowers_its_capacitance(sphere_as_ellipse, oblate_spheroid):
    """A spheroid flattened to half height has less surface, so less topload
    capacitance and a higher resonant frequency."""
    _, sphere = sphere_as_ellipse
    _, oblate = oblate_spheroid
    assert oblate.topload_effective_capacitance < 0.95 * sphere.topload_effective_capacitance
    assert oblate.resonant_frequency > sphere.resonant_frequency
