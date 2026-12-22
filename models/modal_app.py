"""Run a model on a rented GPU that stops by itself when nobody uses it.

    pip install modal && modal setup
    modal secret create voxa-key VOXA_KEY=choose-a-long-key
    VOXA_MODEL=mammoscreen modal deploy modal_app.py
"""

import os

import modal

NAME = os.environ.get("VOXA_MODEL", "mammoscreen")
image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install_from_requirements("requirements.txt")
    .env({"VOXA_MODEL": NAME, "VOXA_WEIGHTS": "/weights"})
    .add_local_python_source("voxa_models")
)
app = modal.App(f"voxa-{NAME}")


@app.function(
    image=image,
    gpu="T4",
    timeout=1800,
    scaledown_window=120,  # seconds of waiting before the GPU is given back
    max_containers=1,  # one GPU at most, so the bill has a limit
    volumes={"/weights": modal.Volume.from_name("voxa-weights", create_if_missing=True)},
    secrets=[modal.Secret.from_name("voxa-key")],
)
@modal.concurrent(max_inputs=20)
@modal.asgi_app()
def api():
    from voxa_models.server import app as server

    return server
