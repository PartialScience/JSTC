"""
The coil JSTC imports from JavaTC's demo file must reproduce JavaTC's results.

`frontend/src/javatc/__fixtures__/demoImport.json` is the request payload the frontend's
JavaTC importer builds from JavaTC 13.6's own demo load file (the disc given
a 1/16 in thickness). A frontend test
(frontend/src/javatc/backendFixture.test.ts) fails if the importer's output
ever differs from this file, so a pass here means: a coil saved from JavaTC
and imported into JSTC is the same coil, and solves to JavaTC's published
numbers within the project's standing accuracy tolerances
(tests/simulation/test_javatc_e2e.py).

Do NOT loosen a tolerance to make a regression pass.
"""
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
IMPORTED_COIL = json.loads(_FIXTURE_PATH.read_text())

# JavaTC 13.6 consolidated output for its demo coil (SI)
JAVATC = dict(
    f_res_hz=230.24e3,
    ldc_h=17.388e-3,
    les_h=17.230e-3,
    lee_h=17.808e-3,
    cdc_f=39.452e-12,
    ces_f=27.733e-12,
    cee_f=26.832e-12,
    topload_c_f=23.287e-12,
    wire_length_m=1063.4 * 0.3048,
    primary_ldc_h=25.713e-6,
    primary_f_hz=225.17e3,
    lm_h=86.277e-6,
    coupling_k=0.129,
)


@pytest.fixture(scope="module")
def response():
    """One full solve of the imported coil, shared by every assertion."""
    bundle = compute_matrices(MatricesRequest.model_validate({"coil": IMPORTED_COIL}))
    return analyze(
        AnalyzeRequest.model_validate({"coil": IMPORTED_COIL, "bundle": bundle.model_dump()})
    )


class TestImportedGeometry:
    def test_is_in_metres(self):
        assert IMPORTED_COIL["unit_scale"] == 1
        assert IMPORTED_COIL["r_max"] == pytest.approx(100 * 0.0254)
        assert IMPORTED_COIL["z_max"] == pytest.approx(150 * 0.0254)

    def test_wire_length(self, response):
        assert response.secondary.conductor_length == pytest.approx(
            JAVATC["wire_length_m"], rel=0.001
        )


class TestImportedSecondary:
    def test_resonant_frequency(self, response):
        assert response.secondary.resonant_frequency == pytest.approx(
            JAVATC["f_res_hz"], rel=0.01
        )

    def test_inductances(self, response):
        sec = response.secondary
        assert sec.dc_inductance == pytest.approx(JAVATC["ldc_h"], rel=0.01)
        assert sec.effective_series_inductance == pytest.approx(JAVATC["les_h"], rel=0.03)
        assert sec.energy_inductance == pytest.approx(JAVATC["lee_h"], rel=0.03)

    def test_capacitances(self, response):
        sec = response.secondary
        assert sec.effective_shunt_capacitance == pytest.approx(JAVATC["ces_f"], rel=0.03)
        assert sec.energy_capacitance == pytest.approx(JAVATC["cee_f"], rel=0.03)
        assert sec.dc_capacitance == pytest.approx(JAVATC["cdc_f"], rel=0.12)

    def test_topload_capacitance(self, response):
        assert response.secondary.topload_effective_capacitance == pytest.approx(
            JAVATC["topload_c_f"], rel=0.02
        )


class TestImportedPrimaryAndCoupling:
    def test_primary(self, response):
        assert response.primary.dc_inductance == pytest.approx(
            JAVATC["primary_ldc_h"], rel=0.01
        )
        assert response.primary.resonant_frequency.value == pytest.approx(
            JAVATC["primary_f_hz"], rel=0.01
        )

    def test_coupling(self, response):
        assert response.coupling.mutual_inductance == pytest.approx(JAVATC["lm_h"], rel=0.01)
        assert response.coupling.coupling_coefficient == pytest.approx(
            JAVATC["coupling_k"], rel=0.02
        )
