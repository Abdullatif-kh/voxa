"""Brain tumour segmentation with MONAI's SegResNet bundle (Apache-2.0).

https://huggingface.co/MONAI/brats_mri_segmentation
"""

from itertools import combinations
from pathlib import Path

import numpy as np
import torch

from ..contract import Mask, MaskLabel, Measurement, ModelInfo, Result, Variant
from ..weights import fetch
from .base import Adapter

WEIGHTS = "https://huggingface.co/MONAI/brats_mri_segmentation/resolve/main/models/model.ts"
LABELS = [
    MaskLabel(value=1, key="edema", label="Swelling (edema)"),
    MaskLabel(value=2, key="core", label="Non-enhancing core"),
    MaskLabel(value=3, key="enhancing", label="Enhancing tumour"),
]


def normalize(volume: np.ndarray) -> np.ndarray:
    """Zero mean and unit variance over the brain, ignoring the empty background."""
    out = volume.astype(np.float32)
    brain = out != 0
    if brain.any():
        out[brain] = (out[brain] - out[brain].mean()) / max(float(out[brain].std()), 1e-6)
    return out


def crop_to_brain(stack: np.ndarray, multiple: int = 8) -> tuple[slice, slice, slice]:
    """Smallest box around the brain whose sides fit the network's down-sampling."""
    box = []
    for axis in range(3):
        others = tuple(i for i in range(4) if i != axis + 1)
        used = np.flatnonzero(np.any(stack != 0, axis=others))
        size, limit = int(used[-1] - used[0] + 1), stack.shape[axis + 1]
        want = min(-(-size // multiple) * multiple, limit // multiple * multiple)
        start = max(0, min(int(used[0]) - (want - size) // 2, limit - want))
        box.append(slice(start, start + want))
    return tuple(box)


def longest_diameter(mask: np.ndarray, spacing: tuple[float, float]) -> float:
    """Longest in-plane distance, in mm, over all axial slices."""
    best = 0.0
    angles = np.linspace(0, np.pi, 60, endpoint=False)
    for z in np.flatnonzero(mask.any(axis=(0, 1))):
        points = np.argwhere(mask[:, :, z]) * np.array(spacing)
        for angle in angles:
            along = points @ np.array([np.cos(angle), np.sin(angle)])
            best = max(best, float(np.ptp(along)))
    return best


class BratsSegResNet(Adapter):
    name = "BraTS SegResNet"
    version = "0.5.4"
    task = "brain_mri"
    body = ["head"]
    roles = required = ["t1c", "t1", "t2", "flair"]
    variants = [
        Variant(id="fast", name="Read once", description="Reads the scan once. The fastest."),
        Variant(id="careful", name="Read 8 times", description="Reads the scan 8 times, mirrored, and takes the average. Slower."),
    ]

    def __init__(self, weights: Path | None = None) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.net = torch.jit.load(str(weights or fetch(WEIGHTS)), map_location=self.device).eval()

    def segment(self, stack: np.ndarray, variant: str = "fast") -> np.ndarray:
        """`stack` is (4, x, y, z) in the order t1c, t1, t2, flair."""
        box = crop_to_brain(stack)
        x = np.stack([normalize(channel) for channel in stack])[(slice(None), *box)]
        with torch.inference_mode():
            tensor = torch.from_numpy(x.copy())[None].to(self.device)
            flips = [()] if variant == "fast" else [f for n in range(4) for f in combinations((2, 3, 4), n)]
            total = sum(self.net(tensor.flip(f)).sigmoid().flip(f) for f in flips)
            probability = (total / len(flips))[0].cpu().numpy()
        core, whole, enhancing = probability > 0.5
        out = np.zeros(stack.shape[1:], np.uint8)
        inside = np.zeros(core.shape, np.uint8)
        inside[whole], inside[core], inside[enhancing] = 1, 2, 3
        out[box] = inside
        return out

    def predict(self, files: dict[str, Path], variant: str = "fast") -> Result:
        import nibabel as nib

        # The network learned from scans stored right, front, head. A scan may arrive in any order.
        stored = nib.load(files[self.roles[0]])
        scans = [nib.as_closest_canonical(nib.load(files[role])) for role in self.roles]
        if len({scan.shape for scan in scans}) != 1:
            raise ValueError("The four scans must be aligned and have the same size.")
        spacing = tuple(float(v) for v in scans[0].header.get_zooms()[:3])
        mask = self.segment(np.stack([np.asarray(scan.dataobj, np.float32) for scan in scans]), variant)
        back = nib.orientations.ornt_transform(nib.io_orientation(scans[0].affine), nib.io_orientation(stored.affine))
        result = self.report(mask, spacing, variant)
        result.mask = Mask.from_array(nib.apply_orientation(mask, back).astype(np.uint8), LABELS)
        return result

    def report(self, mask: np.ndarray, spacing: tuple[float, float, float], variant: str) -> Result:
        ml = float(np.prod(spacing)) / 1000
        volume = lambda region: round(float(region.sum()) * ml, 1)
        return Result(
            model=ModelInfo(name=self.name, version=self.version, variant=variant),
            measurements=[
                Measurement(key="whole", label="Whole tumour", value=volume(mask > 0), unit="mL"),
                *[Measurement(key=l.key, label=l.label, value=volume(mask == l.value), unit="mL") for l in reversed(LABELS)],
                Measurement(key="diameter", label="Longest enhancing diameter",
                            value=round(longest_diameter(mask == 3, spacing[:2]), 1), unit="mm"),
            ],
            mask=Mask.from_array(mask, LABELS),
        )
