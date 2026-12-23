"""The Voxa Model API, version 1. The web app validates the same shapes in src/lib/contract.ts."""

from __future__ import annotations

import base64
import gzip
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field

Body = Literal["head", "neck", "chest", "breast", "abdomen", "pelvis", "spine", "limb"]
Task = Literal["brain_mri", "ct", "mammogram", "lumbar_mri", "mri", "xray"]


class InputFile(BaseModel):
    role: str
    name: str
    url: str


class Variant(BaseModel):
    """A version of the model the doctor can pick, such as fast or careful."""

    id: str
    name: str
    description: str


class Health(BaseModel):
    name: str
    version: str
    task: Task
    roles: list[str]
    required: list[str]
    variants: list[Variant]
    device: str
    # What the model was made for. Voxa uses it to recommend the right model.
    body: list[Body] = []
    max_slice_mm: float | None = None


class AnalyzeRequest(BaseModel):
    id: str
    task: Task
    variant: str
    files: list[InputFile] = Field(min_length=1, max_length=8)
    callback_url: str | None = None


class ModelInfo(BaseModel):
    name: str
    version: str
    variant: str


class Score(BaseModel):
    key: str
    label: str
    value: float = Field(ge=0, le=1)


class Measurement(BaseModel):
    key: str
    label: str
    value: float
    unit: str


class Grade(BaseModel):
    level: str
    key: str
    label: str
    value: str
    abnormal: bool = False


class MaskLabel(BaseModel):
    value: int
    key: str
    label: str


class Mask(BaseModel):
    """A label map in the voxel order of the input: x fastest, then y, then z."""

    shape: tuple[int, int, int]
    labels: list[MaskLabel]
    encoding: Literal["gzip+base64"] = "gzip+base64"
    data: str

    @classmethod
    def from_array(cls, volume: np.ndarray, labels: list[MaskLabel]) -> "Mask":
        raw = volume.astype(np.uint8).tobytes(order="F")
        return cls(shape=volume.shape, labels=labels, data=base64.b64encode(gzip.compress(raw, 6)).decode())


class Result(BaseModel):
    model: ModelInfo
    scores: list[Score] = []
    measurements: list[Measurement] = []
    grades: list[Grade] = []
    mask: Mask | None = None
