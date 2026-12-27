# Notes for agents working in this repo

## Dependencies and security

Every dependency in this project is pinned, and the pins only move on
purpose. Treat a dependency edit as a security-relevant change.

### Where the pins live

| What | Where | Pinned by |
|---|---|---|
| Frontend packages | `frontend/package.json`, `frontend/package-lock.json` | lockfile (version + sha512) |
| Root dev tooling | `package.json`, `package-lock.json` | lockfile |
| API runtime packages | `api/requirements.txt` | exact `==` |
| API test/dev packages | `api/requirements-dev.txt` | exact `==` |
| Indirect Python packages | `api/constraints.txt` | exact `==`, applied with `pip -c` |
| PyMFEM | `PYMFEM_COMMIT` in `api/Dockerfile` and `.devcontainer/Dockerfile` | git commit |
| PyMFEM build tools | `api/pymfem-build-constraints.txt` | exact `==` |
| Base image | `FROM` lines in both Dockerfiles | tag + digest |
| Dev container features | `.devcontainer/devcontainer-lock.json` | digest |

A package the code imports must be declared in one of the requirements
files. A package installed by hand in the dev container disappears on the
next rebuild.

### On every change that touches a dependency

1. Run `npm audit` in the repo root and in `frontend/`. Both report 0
   vulnerabilities; keep it that way.
2. Run `npm audit signatures` in `frontend/` after any lockfile change.
3. Check the Python pins against the OSV database (`pip-audit -r
   api/requirements.txt`, or a query to `https://api.osv.dev/v1/querybatch`).
4. Do not take a release younger than 7 days. `.npmrc` enforces this for npm
   (`min-release-age`); for PyPI, check the upload date before pinning.
   Compromised releases are usually pulled within hours to days.
5. After changing a Python pin, install into a clean virtualenv with
   `-c api/constraints.txt`, run the API tests, and update the affected
   lines of `api/constraints.txt` from `pip freeze`. An indirect package
   missing from that file floats to the newest release at build time.
6. Add new packages by exact version, and only when the code needs them.
   Check the name is the real project (typosquats are common).
7. Never add a dependency that resolves from a git URL, tarball URL or a
   registry other than npmjs.org / pypi.org without it being pinned by
   commit or hash and called out in the change description.
8. Review any new install script npm reports before allowing it.
9. After changing API packages, regenerate the API types (`npm run gen:api`)
   and commit the result: FastAPI/pydantic upgrades change the OpenAPI output.

### When you are in the repo for another reason

Check for security upgrades at the start of a task that touches the frontend
or API: `npm audit` in both package roots takes seconds. Report anything it
finds even when fixing it is out of scope.

### Moving the slow pins

These change the `mfem-builder` Docker stage or the base image, so each one
costs a ~20 minute rebuild and a dev container restart. Batch them.

- **Base image.** Look up the current digest of the `python:3.12.x-slim` tag
  and replace the tag and digest in all four `FROM` lines (two per
  Dockerfile). A digest pin also freezes the Debian packages underneath, so
  move it periodically to pick up OS security patches, not only when Python
  itself releases.
- **PyMFEM.** Change `PYMFEM_COMMIT` in both Dockerfiles. A newer commit can
  bring a newer MFEM, which changes solver behaviour: re-run the full API
  test suite and the validation cases. Check that commit's `pyproject.toml`
  build requirements against `api/pymfem-build-constraints.txt`.
- **Numerics stack** (numpy, scipy, numba, gmsh, mpi4py, matplotlib,
  pypardiso). The solver results are validated against these exact versions.
  Move them for a security fix or a deliberate upgrade, not to be current.

Dry-run a PyMFEM or build-constraint change inside the running dev container
before rebuilding: build the wheel in a clean virtualenv with `PIP_CONSTRAINT`
set, install it with `api/requirements-dev.txt` into a second clean
virtualenv, and run the API tests there.

### Runtime posture to preserve

- The production image runs the API as an unprivileged user, with the app
  tree read-only to that user and no compilers or download tools installed.
- The API holds no secrets, makes no outbound network calls and writes
  nothing outside `/tmp`. A change that breaks any of these needs to say so.
- MFEM, gmsh and MKL are native code driven by request data. Every request
  field that sizes a mesh, an array or a loop needs a validated upper bound
  in its pydantic schema.
- The Vite dev server binds all interfaces so the dev container can forward
  it. Keep Vite on a release line that receives security fixes.
