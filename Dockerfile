# The API, with the engine, vision and advisor inside it.
#
#   docker build -t shifttwin-api .
#   docker run -p 8080:8080 shifttwin-api      # localhost:8080/docs
#
# Without DATABASE_URL, stations are lost when the container stops.
FROM python:3.11-slim

# OpenCV needs libgl1 and libglib; MediaPipe's pose landmarker also loads libEGL and libGLES.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libegl1 libgles2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY contracts contracts
COPY engine engine
COPY vision vision
COPY advisor advisor
COPY api api
RUN pip install --no-cache-dir -e contracts -e engine -e "vision[video]" -e advisor -e "api[postgres]" \
    && useradd --create-home app \
    && chown app /app
USER app

# Fetch the pose model now, so the first clip doesn't wait for it.
RUN python -c "from shifttwin_vision.landmarks import _model; print(_model())"

# Cloud Run chooses the port.
CMD exec uvicorn shifttwin_api.main:app --host 0.0.0.0 --port ${PORT:-8080}
