FROM python:3.11-slim
ENV DB_PATH=/data/places.db PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr tesseract-ocr-rus ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /service
COPY requirements-media.txt .
RUN pip install --no-cache-dir -r requirements-media.txt && useradd --create-home --uid 10001 pair && mkdir /data && chown pair:pair /data
COPY app.py discover.py planner.py importing.py media.py ./
COPY static ./static
USER pair
CMD ["python","app.py"]
