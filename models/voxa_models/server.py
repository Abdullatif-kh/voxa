"""Serve one model over the Voxa Model API.

    VOXA_MODEL=mammoscreen VOXA_KEY=choose-a-long-key uvicorn voxa_models.server:app
"""

import hmac
import logging
import os
import tempfile
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse

from .adapters import load
from .contract import AnalyzeRequest, Health, Result

log = logging.getLogger("voxa")
MAX_BYTES = 1024 * 1024 * 1024
gpu = threading.Lock()  # one scan at a time, so two doctors never exhaust the memory


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not hasattr(app.state, "model"):
        app.state.model = load(os.environ.get("VOXA_MODEL", "template"))
    yield


app = FastAPI(title="Voxa Model API", version="1", lifespan=lifespan)


def check_key(authorization: str = Header("")) -> None:
    key = os.environ.get("VOXA_KEY", "")
    if len(key) < 16:
        raise HTTPException(503, "Set VOXA_KEY to at least 16 characters on the model server.")
    if not hmac.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
        raise HTTPException(401, "The key is wrong.")


@app.get("/v1/health", dependencies=[Depends(check_key)])
def health() -> Health:
    m = app.state.model
    return Health(name=m.name, version=m.version, task=m.task, roles=m.roles,
                  required=m.required, variants=m.variants, device=m.device,
                  body=m.body, max_slice_mm=m.max_slice_mm)


def download(url: str, target: Path) -> None:
    size = 0
    with httpx.stream("GET", url, timeout=60) as response, target.open("wb") as out:
        response.raise_for_status()
        for chunk in response.iter_bytes():
            size += len(chunk)
            if size > MAX_BYTES:
                raise ValueError("The file is larger than 1 GB.")
            out.write(chunk)


def run(job: AnalyzeRequest) -> Result:
    with tempfile.TemporaryDirectory() as folder:  # scans are deleted as soon as the run ends
        files = {}
        for i, item in enumerate(job.files):
            suffix = "".join(Path(item.name).suffixes[-2:])
            files[item.role] = Path(folder) / f"{i}{suffix}"
            download(item.url, files[item.role])
        with gpu:
            return app.state.model.predict(files, job.variant)


def run_and_report(job: AnalyzeRequest) -> None:
    try:
        body = {"status": "done", "result": run(job).model_dump()}
    except Exception as error:  # the doctor must hear about every failure
        log.exception("run %s failed", job.id)
        body = {"status": "failed", "error": str(error)[:300]}
    httpx.post(job.callback_url, json=body, timeout=60).raise_for_status()


@app.post("/v1/analyze", dependencies=[Depends(check_key)])
def analyze(job: AnalyzeRequest, tasks: BackgroundTasks):
    m = app.state.model
    given = {f.role for f in job.files}
    if job.task != m.task:
        raise HTTPException(422, f"{m.name} reads {m.task}, not {job.task}.")
    if job.variant not in {v.id for v in m.variants}:
        raise HTTPException(422, f"{m.name} has no version called {job.variant}.")
    if missing := set(m.required) - given:
        raise HTTPException(422, f"Missing scans: {', '.join(sorted(missing))}.")
    if unknown := given - set(m.roles):
        raise HTTPException(422, f"Unknown scans: {', '.join(sorted(unknown))}.")
    if job.callback_url:
        tasks.add_task(run_and_report, job)
        return JSONResponse({"status": "accepted"}, status_code=202)
    try:
        return {"status": "done", "result": run(job)}
    except (ValueError, OSError) as error:
        raise HTTPException(422, str(error)[:300]) from error
