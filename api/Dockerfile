# syntax=docker/dockerfile:1
#
# Production image for the JSTC backend. Build from the repo root:
#     docker build -f api/Dockerfile -t jstc-api .
#
# Two stages: the slow PyMFEM compile is isolated (and layer-cached) in
# stage 1, so editing app code or requirements never re-triggers it.
#
# Everything that enters the image is pinned: the base image by digest,
# PyMFEM by commit, its build tools by pymfem-build-constraints.txt and the
# Python packages by requirements.txt + constraints.txt. AGENTS.md
# ("Dependencies and security") describes how to move each pin. The base
# image and the PyMFEM commit are also named in .devcontainer/Dockerfile -
# keep the two in step.

# ---------------------------------------------------------------------------
# Stage 1: build the PyMFEM wheel (~20 min; cached unless this stage changes)
# ---------------------------------------------------------------------------
FROM python:3.12.13-slim@sha256:229a2c5bfa27522db7815ea81f9bed70af17ccb9de9fc7ad142b1877b5830d36 AS mfem-builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential g++ libopenmpi-dev openmpi-bin swig git \
    && rm -rf /var/lib/apt/lists/*

# Pins every pip install in this stage. PIP_CONSTRAINT covers the packages
# installed directly; PIP_BUILD_CONSTRAINT covers the isolated build
# environment `pip wheel` creates for PyMFEM, which is where the SWIG that
# generates the wrappers comes from. This PyMFEM commit does not compile with
# SWIG 4.5 or newer.
COPY api/pymfem-build-constraints.txt /tmp/pymfem-build-constraints.txt
ENV PIP_CONSTRAINT=/tmp/pymfem-build-constraints.txt \
    PIP_BUILD_CONSTRAINT=/tmp/pymfem-build-constraints.txt

# Build-time deps for PyMFEM's parallel build.
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir setuptools numpy mpi4py swig

# PyMFEM at the commit that builds MFEM 4.9.0. PyMFEM's own build fetches
# MFEM, HYPRE, METIS and GSLIB at revisions fixed by that commit.
ARG PYMFEM_COMMIT=2337b8dc8d5937918287aa8eb18a7d1eca765651

# Build MFEM + PyMFEM (parallel + GSLIB) into a wheel.
RUN git clone https://github.com/mfem/PyMFEM.git /pymfem \
    && cd /pymfem \
    && git checkout --detach "${PYMFEM_COMMIT}" \
    && pip wheel ./ --no-deps -w /wheels -C"with-parallel=Yes" -C"with-gslib=Yes"

# ---------------------------------------------------------------------------
# Stage 2: runtime
# ---------------------------------------------------------------------------
FROM python:3.12.13-slim@sha256:229a2c5bfa27522db7815ea81f9bed70af17ccb9de9fc7ad142b1877b5830d36 AS runtime

# Runtime libraries only: MPI (MFEM/mpi4py), OpenGL/X11 (gmsh), OpenMP
# (MKL/numba). No compilers or download tools - every Python package below
# installs from a binary wheel.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libopenmpi40 openmpi-bin \
    libgl1 libglu1-mesa libxrender1 libxcursor1 libxft2 libxinerama1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# The MFEM wheel and the app requirements resolve together under
# constraints.txt, so every package - including the wheel's own dependencies
# and everything indirect - lands on its pinned version.
# --only-binary makes a package without a wheel fail the build instead of
# reaching for a compiler that is not there.
COPY --from=mfem-builder /wheels /wheels
COPY api/requirements.txt api/constraints.txt ./
RUN pip install --no-cache-dir pip==26.3.1 \
    && pip install --no-cache-dir --only-binary :all: -c constraints.txt \
       /wheels/*.whl -r requirements.txt \
    && rm -rf /wheels

# Application code, owned by root and read-only to the user the server runs
# as: the app never writes to its own tree. Bytecode is compiled here because
# that user cannot write __pycache__.
COPY api/ ./
RUN python -m compileall -q /app \
    && chmod -R a-w,a+rX /app \
    && useradd -m -u 1001 appuser
USER appuser

# Production defaults - all overridable at deploy time. The thread counts and
# worker count are the tuning dials for your instance size (see comments):
#   WEB_CONCURRENCY = gunicorn workers (processes)  -> concurrent FEM solves
#   *_NUM_THREADS   = threads per solve (MKL/gmsh)  -> speed of each solve
# Keep workers x threads <= vCPUs. Default targets a ~2 vCPU / 2 GB box:
# 2 workers (crash isolation + 2 concurrent solves), 1 thread each.
#
# MPLCONFIGDIR keeps matplotlib's cache under /tmp, the one path that must be
# writable, so the image runs with a read-only root filesystem.
ENV JSTC_WARMUP=1 \
    WEB_CONCURRENCY=2 \
    JSTC_MESH_THREADS=1 \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MPLCONFIGDIR=/tmp/matplotlib \
    PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD python -c "import os,urllib.request as u; u.urlopen('http://localhost:%s/health' % os.environ['PORT'], timeout=4)" || exit 1

# Gunicorn manages Uvicorn workers. Binds $PORT (Cloud Run/Fly inject it).
# Long timeout for the occasional heavy FEM solve; max-requests recycles
# workers to shrug off any native memory growth. The control socket (a local
# admin interface gunicorn would create under the home directory) is off:
# nothing uses it and the container needs no writable path outside /tmp.
CMD exec gunicorn main:app \
    -k uvicorn.workers.UvicornWorker \
    -w "${WEB_CONCURRENCY}" \
    -b "0.0.0.0:${PORT}" \
    --timeout 120 --graceful-timeout 30 \
    --max-requests 300 --max-requests-jitter 60 \
    --no-control-socket \
    --access-logfile - --error-logfile -
