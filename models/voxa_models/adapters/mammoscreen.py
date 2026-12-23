"""Breast cancer score and density with Mammoscreen (Apache-2.0).

https://huggingface.co/ianpan/mammoscreen

The network is rebuilt here from its published description, so the weights load
without running any code downloaded from the internet.
"""

from pathlib import Path

import cv2
import numpy as np
import timm
import torch
from safetensors.torch import load_file
from torch import nn

from ..contract import Grade, ModelInfo, Result, Score, Variant
from ..weights import fetch
from .base import Adapter

HUB = "https://huggingface.co/ianpan"
# (height, width, keep the breast's proportions)
SIZES = [(2048, 1024, False), (1920, 1280, False), (1536, 1536, True)]
DENSITY = ["A", "B", "C", "D"]


def read_image(path: Path) -> np.ndarray:
    """Read DICOM, PNG or JPEG as an 8-bit image with a dark background."""
    if path.read_bytes()[128:132] == b"DICM":
        from pydicom import dcmread
        from pydicom.pixels import apply_voi_lut

        scan = dcmread(path)
        pixels = apply_voi_lut(scan.pixel_array, scan).astype(np.float32)
        if scan.PhotometricInterpretation == "MONOCHROME1":
            pixels = pixels.max() - pixels
        pixels -= pixels.min()
        return (pixels / max(float(pixels.max()), 1e-6) * 255).astype(np.uint8)
    image = cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise ValueError(f"Could not read {path.name} as an image.")
    return image


class Head(nn.Module):
    def __init__(self, backbone: str, features: int, outputs: int) -> None:
        super().__init__()
        self.backbone = timm.create_model(backbone, pretrained=False, num_classes=0, global_pool="", in_chans=1)
        self.linear = nn.Linear(features, outputs)


class Cropper(Head):
    def __init__(self) -> None:
        super().__init__("mobilenetv3_small_100", 1024, 4)
        self.pooling = nn.Module()
        self.pooling.p = nn.Parameter(torch.ones(1) * 3)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        p = self.pooling.p
        pooled = self.backbone(x).clamp(min=1e-6).pow(p).mean((2, 3)).pow(1 / p)
        return self.linear(pooled).sigmoid()


class Screener(Head):
    def __init__(self) -> None:
        super().__init__("tf_efficientnetv2_s", 1280, 5)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.linear(self.backbone(x).mean((2, 3)))


def scale(image: np.ndarray) -> torch.Tensor:
    return torch.from_numpy(image.astype(np.float32) / 127.5 - 1)[None, None]


def fit(image: np.ndarray, height: int, width: int, keep: bool) -> np.ndarray:
    h, w = image.shape
    if keep:
        ratio = max(height, width) / max(h, w)
        image = cv2.resize(image, (round(w * ratio), round(h * ratio)))
        h, w = image.shape
        top, left = (height - h) // 2, (width - w) // 2
        return cv2.copyMakeBorder(image, top, height - h - top, left, width - w - left, cv2.BORDER_CONSTANT)
    if h / w > height / width:
        extra = round(h / (height / width)) - w
        image = np.pad(image, ((0, 0), (extra // 2, extra - extra // 2)))
    return cv2.resize(image, (width, height))


class Mammoscreen(Adapter):
    name = "Mammoscreen"
    version = "1.0"
    task = "mammogram"
    body = ["breast"]
    roles = ["cc", "mlo"]
    variants = [
        Variant(id="ensemble", name="Read 3 times", description="Three networks read each view, then their answers are averaged."),
        Variant(id="single", name="Read once", description="One network reads each view. About three times faster."),
    ]

    def __init__(self, folder: Path | None = None) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        path = lambda repo: folder / repo / "model.safetensors" if folder else fetch(f"{HUB}/{repo}/resolve/main/model.safetensors")
        self.cropper = Cropper()
        self.cropper.load_state_dict(load_file(path("mammo-crop")))
        weights, self.screeners = load_file(path("mammoscreen")), []
        for i in range(len(SIZES)):
            net = Screener()
            net.load_state_dict({k.removeprefix(f"net{i}."): v for k, v in weights.items() if k.startswith(f"net{i}.")})
            self.screeners.append(net.eval().to(self.device))
        self.cropper.eval().to(self.device)

    def crop(self, image: np.ndarray) -> np.ndarray:
        with torch.inference_mode():
            box = self.cropper(scale(cv2.resize(image, (256, 256))).to(self.device))[0].cpu().numpy()
        h, w = image.shape
        x, y, bw, bh = (box * [w, h, w, h]).astype(int)
        cropped = image[y : y + bh, x : x + bw]
        return cropped if min(cropped.shape) > 64 else image

    def score(self, images: list[np.ndarray], variant: str = "ensemble") -> tuple[float, np.ndarray]:
        cancer, density = [], []
        with torch.inference_mode():
            readers = list(zip(SIZES, self.screeners))
            for (h, w, keep), net in readers if variant == "ensemble" else readers[-1:]:
                for image in images:
                    out = net(scale(fit(image, h, w, keep)).to(self.device))[0].cpu()
                    cancer.append(float(out[0].sigmoid()))
                    density.append(out[1:].softmax(0).numpy())
        return float(np.mean(cancer)), np.mean(density, axis=0)

    def predict(self, files: dict[str, Path], variant: str = "ensemble") -> Result:
        cancer, density = self.score([self.crop(read_image(path)) for path in files.values()], variant)
        best = int(density.argmax())
        return Result(
            model=ModelInfo(name=self.name, version=self.version, variant=variant),
            scores=[
                Score(key="cancer", label="Cancer score", value=round(cancer, 4)),
                *[Score(key=f"density_{d.lower()}", label=f"Density {d}", value=round(float(p), 4)) for d, p in zip(DENSITY, density)],
            ],
            grades=[Grade(level="breast", key="density", label="Breast density", value=DENSITY[best])],
        )
