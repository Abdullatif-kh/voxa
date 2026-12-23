"""Start here to connect your own model."""

from pathlib import Path

from ..contract import ModelInfo, Result, Score, Variant
from .base import Adapter


class Template(Adapter):
    name = "My model"
    version = "0.1.0"
    task = "mammogram"
    body = ["breast"]
    roles = ["cc", "mlo"]
    variants = [Variant(id="standard", name="Standard", description="The only version so far.")]

    def __init__(self) -> None:
        # Load your weights once here, not in predict().
        pass

    def predict(self, files: dict[str, Path], variant: str) -> Result:
        # 1. Read the files. 2. Run your model. 3. Return what it found.
        return Result(
            model=ModelInfo(name=self.name, version=self.version, variant=variant),
            scores=[Score(key="cancer", label="Cancer score", value=0.0)],
        )
