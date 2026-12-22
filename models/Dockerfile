# docker build -t voxa-model models
# docker run --gpus all -p 8000:8000 -e VOXA_MODEL=mammoscreen -e VOXA_KEY=choose-a-long-key voxa-model
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY voxa_models voxa_models

RUN useradd --create-home voxa && mkdir /weights && chown voxa /weights
USER voxa
ENV VOXA_WEIGHTS=/weights
VOLUME /weights
EXPOSE 8000
CMD ["uvicorn", "voxa_models.server:app", "--host", "0.0.0.0", "--port", "8000"]
