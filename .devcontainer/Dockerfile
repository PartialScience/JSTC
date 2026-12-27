# Dev container image. Everything that enters it is pinned: the base image by
# digest, PyMFEM by commit, its build tools by
# api/pymfem-build-constraints.txt and the Python packages by
# api/requirements-dev.txt + api/constraints.txt. AGENTS.md ("Dependencies
# and security") describes how to move each pin. The base image and the
# PyMFEM commit are also named in api/Dockerfile - keep the two in step.

# ---------------------------------------------------------------------------
# Stage 1: build PyMFEM (slow ~20 min, but cached — only rebuilds if this
# stage itself changes, never when the api requirements change)
# ---------------------------------------------------------------------------
FROM python:3.12.13-slim@sha256:229a2c5bfa27522db7815ea81f9bed70af17ccb9de9fc7ad142b1877b5830d36 AS mfem-builder

RUN apt-get update && apt-get install -y \
    build-essential \
    g++ \
    libopenmpi-dev \
    openmpi-bin \
    swig \
    git

# Pins every pip install in this stage. PIP_CONSTRAINT covers the packages
# installed directly; PIP_BUILD_CONSTRAINT covers the isolated build
# environment `pip wheel` creates for PyMFEM, which is where the SWIG that
# generates the wrappers comes from. This PyMFEM commit does not compile with
# SWIG 4.5 or newer.
COPY ./api/pymfem-build-constraints.txt /tmp/pymfem-build-constraints.txt
ENV PIP_CONSTRAINT=/tmp/pymfem-build-constraints.txt \
    PIP_BUILD_CONSTRAINT=/tmp/pymfem-build-constraints.txt

# Build-time Python deps for PyMFEM's parallel build.
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir setuptools numpy mpi4py swig

# PyMFEM at the commit that builds MFEM 4.9.0. PyMFEM's own build fetches
# MFEM, HYPRE, METIS and GSLIB at revisions fixed by that commit.
ARG PYMFEM_COMMIT=2337b8dc8d5937918287aa8eb18a7d1eca765651

# Build MFEM + PyMFEM with parallel and GSLIB support into a wheel
RUN git clone https://github.com/mfem/PyMFEM.git /pymfem_installation && \
    cd /pymfem_installation && \
    git checkout --detach "${PYMFEM_COMMIT}" && \
    pip wheel ./ --no-deps -w /wheels -C"with-parallel=Yes" -C"with-gslib=Yes"

# ---------------------------------------------------------------------------
# Stage 2: dev image
# ---------------------------------------------------------------------------
FROM python:3.12.13-slim@sha256:229a2c5bfa27522db7815ea81f9bed70af17ccb9de9fc7ad142b1877b5830d36

# Build tools and MPI (kept in the dev image for development use)
RUN apt-get update && apt-get install -y \
    build-essential \
    g++ \
    libopenmpi-dev \
    openmpi-bin \
    swig \
    git

# X11 display for matplotlib (x11-apps is development/testing only)
# (apt-get update in each layer: the index from a previously cached layer
# goes stale and old package versions 404 from the Debian archive)
RUN apt-get update && apt-get install -y \
    python3-tk \
    tk-dev \
    x11-apps

# OpenGL and X11 libraries for gmsh
RUN apt-get update && apt-get install -y \
    libgl1 \
    libglu1-mesa \
    libxrender1 \
    libxcursor1 \
    libxft2 \
    libxinerama1

RUN pip install --no-cache-dir pip==26.3.1 setuptools==84.2.1

# The PyMFEM wheel prebuilt in stage 1 and the app requirements resolve
# together under constraints.txt, so every package - including the wheel's
# own dependencies and everything indirect - lands on its pinned version.
# Editing the requirements files only rebuilds from here, not the MFEM build
# above.
COPY --from=mfem-builder /wheels /wheels
COPY ./api/requirements.txt ./api/requirements-dev.txt ./api/constraints.txt /temp/api/
RUN pip install --no-cache-dir -c /temp/api/constraints.txt \
    /wheels/*.whl -r /temp/api/requirements-dev.txt

CMD ["sleep", "infinity"]
