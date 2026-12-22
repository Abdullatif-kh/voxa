import base64
import gzip

import numpy as np
import pytest
from fastapi.testclient import TestClient

from voxa_models import server
from voxa_models.adapters.base import Adapter
from voxa_models.contract import Mask, MaskLabel, ModelInfo, Result, Score, Variant

KEY = "a-test-key-of-enough-length"


class Fake(Adapter):
    name, version, task = "Fake", "1", "mammogram"
    roles, required = ["cc", "mlo"], ["cc"]
    variants = [Variant(id="one", name="One", description="")]

    def predict(self, files, variant):
        if files["cc"].read_bytes() == b"bad":
            raise ValueError("This picture is damaged.")
        return Result(model=ModelInfo(name=self.name, version=self.version, variant=variant),
                      scores=[Score(key="cancer", label="Cancer", value=0.5)])


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("VOXA_KEY", KEY)
    monkeypatch.setattr(server, "download", lambda url, target: target.write_bytes(url.encode()))
    server.app.state.model = Fake()
    return TestClient(server.app, headers={"Authorization": f"Bearer {KEY}"})


def job(**changes):
    return {"id": "run_1", "task": "mammogram", "variant": "one", "files": [{"role": "cc", "name": "cc.png", "url": "good"}], **changes}


def test_health_says_what_the_model_reads(client):
    body = client.get("/v1/health").json()
    assert body["task"] == "mammogram" and body["required"] == ["cc"]


def test_wrong_key_is_refused(client):
    assert client.get("/v1/health", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert client.post("/v1/analyze", json=job(), headers={"Authorization": ""}).status_code == 401


def test_short_key_never_opens_the_server(client, monkeypatch):
    monkeypatch.setenv("VOXA_KEY", "short")
    assert client.get("/v1/health", headers={"Authorization": "Bearer short"}).status_code == 503


def test_answers_at_once_without_a_callback(client):
    assert client.post("/v1/analyze", json=job()).json()["result"]["scores"][0]["value"] == 0.5


@pytest.mark.parametrize("change", [
    {"task": "ct"},
    {"variant": "two"},
    {"files": [{"role": "mlo", "name": "a.png", "url": "good"}]},
    {"files": [{"role": "cc", "name": "a.png", "url": "good"}, {"role": "x", "name": "b.png", "url": "good"}]},
])
def test_a_job_that_does_not_fit_is_refused(client, change):
    assert client.post("/v1/analyze", json=job(**change)).status_code == 422


@pytest.mark.parametrize("url, status", [("good", "done"), ("bad", "failed")])
def test_the_callback_always_hears_the_end(client, monkeypatch, url, status):
    sent = []

    class Ok:
        def raise_for_status(self): ...

    monkeypatch.setattr(server.httpx, "post", lambda to, json, timeout: sent.append((to, json)) or Ok())
    answer = client.post("/v1/analyze", json=job(callback_url="https://voxa.test/done", files=[{"role": "cc", "name": "a.png", "url": url}]))
    assert answer.status_code == 202
    assert sent[0][0] == "https://voxa.test/done" and sent[0][1]["status"] == status


def test_mask_keeps_the_voxel_order_of_the_scan():
    volume = np.zeros((2, 3, 4), np.uint8)
    volume[1, 0, 0] = 7
    mask = Mask.from_array(volume, [MaskLabel(value=7, key="a", label="A")])
    assert gzip.decompress(base64.b64decode(mask.data))[:2] == bytes([0, 7])
