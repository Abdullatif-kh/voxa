"""Eighteen findings on a chest X-ray with TorchXRayVision's DenseNet (Apache-2.0).

https://github.com/mlmed/torchxrayvision

It learned from several open sets of adult chest X-rays taken from the front.
Every score is moved so that 0.5 is the cut-off its authors chose for that finding. It is not a percentage.
"""

import os
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

import numpy as np
import torch

from ..contract import ModelInfo, Result, Score, Variant
from ..weights import CACHE
from .base import Adapter
from .mammoscreen import read_image

SIZE = 224
KEYS = {"Edema": "lung_edema"}  # "edema" already means the swelling around a brain tumour


def prepare(image: np.ndarray) -> np.ndarray:
    """The middle square of the picture, 224 pixels wide, from -1024 to 1024. This is what the network learned from."""
    from skimage.transform import resize

    h, w = image.shape
    side = min(h, w)
    top, left = (h - side) // 2, (w - side) // 2
    square = image[top : top + side, left : left + side].astype(np.float32)
    small = resize(square, (SIZE, SIZE), preserve_range=True, anti_aliasing=True)
    return (small / 255 * 2 - 1).astype(np.float32) * 1024


class ChestXray(Adapter):
    name = "TorchXRayVision"
    version = "densenet121-all"
    task = "xray"
    body = ["chest"]
    roles = ["i1", "i2", "i3", "i4"]
    required = ["i1"]
    variants = [Variant(id="standard", name="Standard", description="Looks for 18 findings on a chest X-ray taken from the front.")]

    def __init__(self) -> None:
        import torchxrayvision as xrv

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        CACHE.mkdir(parents=True, exist_ok=True)
        with redirect_stdout(StringIO()):  # its progress bar stops the program on some Windows screens
            net = xrv.models.DenseNet(weights="densenet121-res224-all", cache_dir=os.path.join(CACHE, ""))
        self.net = net.eval().to(self.device)

    def predict(self, files: dict[str, Path], variant: str = "standard") -> Result:
        # Only the first picture is read. A second one is often taken from the side, which the network never saw.
        pixels = torch.from_numpy(prepare(read_image(files["i1"])))[None, None].to(self.device)
        with torch.inference_mode():
            found = self.net(pixels)[0].cpu().numpy()
        scores = sorted(((name, float(p)) for name, p in zip(self.net.targets, found) if name), key=lambda s: -s[1])
        return Result(
            model=ModelInfo(name=self.name, version=self.version, variant=variant),
            scores=[Score(key=KEYS.get(name, name.lower().replace(" ", "_")), label=name.replace("_", " "), value=round(p, 4)) for name, p in scores],
        )
