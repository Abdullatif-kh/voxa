from abc import ABC, abstractmethod
from pathlib import Path

from ..contract import Body, Result, Task, Variant


class Adapter(ABC):
    name: str
    version: str
    task: Task
    roles: list[str]          # inputs the model understands
    required: list[str] = []  # inputs it cannot run without
    variants: list[Variant]   # the first one is the default
    device = "cpu"
    body: list[Body] = []              # parts of the body it was made for
    max_slice_mm: float | None = None  # thicker slices than this get a warning

    @abstractmethod
    def predict(self, files: dict[str, Path], variant: str) -> Result:
        """Run the model. `files` maps a role, such as "t1c", to a file on disk."""
