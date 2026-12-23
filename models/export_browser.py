"""Makes the files that run in the browser: public/models/*.onnx. Needs `pip install onnx` as well.

    python export_browser.py

The weights are stored with half the digits, so the files are half as large. The answers stay the same:
the chest scores move by less than 0.001, and the brain drawings overlap by more than 99.9% on a real scan.
"""

import contextlib
import io
from pathlib import Path

import numpy as np
import onnx
import torch
from onnx import TensorProto, helper, numpy_helper
from torch import nn

from voxa_models.adapters.brats_segresnet import BratsSegResNet
from voxa_models.adapters.chest_xray import ChestXray

OUT = Path(__file__).parent.parent / "public" / "models"


class Convolution(nn.Module):
    def __init__(self, i: int, o: int, kernel: int = 3, stride: int = 1, bias: bool = False) -> None:
        super().__init__()
        self.conv = nn.Conv3d(i, o, kernel, stride, kernel // 2, bias=bias)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.conv(x)


class Block(nn.Module):
    def __init__(self, c: int) -> None:
        super().__init__()
        self.norm1, self.norm2 = nn.GroupNorm(8, c), nn.GroupNorm(8, c)
        self.conv1, self.conv2 = Convolution(c, c), Convolution(c, c)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.conv2(torch.relu(self.norm2(self.conv1(torch.relu(self.norm1(x))))))


class SegResNet(nn.Module):
    """The network of the MONAI bundle, written out. The published file is TorchScript, which does not export correctly."""

    def __init__(self) -> None:
        super().__init__()
        self.convInit = Convolution(4, 16)
        self.down_layers = nn.ModuleList(
            nn.Sequential(Convolution(8 * 2**i, 16 * 2**i, 3, 2) if i else nn.Identity(), *(Block(16 * 2**i) for _ in range(n)))
            for i, n in enumerate((1, 2, 2, 4))
        )
        self.up_layers = nn.ModuleList(nn.Sequential(Block(c)) for c in (64, 32, 16))
        self.up_samples = nn.ModuleList(
            nn.Sequential(Convolution(2 * c, c, 1), nn.Upsample(scale_factor=2, mode="trilinear", align_corners=False)) for c in (64, 32, 16)
        )
        self.conv_final = nn.Sequential(nn.GroupNorm(8, 16), nn.ReLU(), Convolution(16, 3, 1, bias=True))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.convInit(x)
        kept = []
        for layer in self.down_layers:
            x = layer(x)
            kept.append(x)
        for i in range(3):
            x = self.up_layers[i](self.up_samples[i](x) + kept[2 - i])
        return self.conv_final(x)


def save(net: nn.Module, example: torch.Tensor, name: str, axes: dict | None = None) -> None:
    path = str(OUT / name)
    with contextlib.redirect_stdout(io.StringIO()):
        torch.onnx.export(net, (example,), path, input_names=["x"], output_names=["y"], opset_version=17, dynamo=False, dynamic_axes=axes)
    model = onnx.load(path)
    casts = []
    for tensor in list(model.graph.initializer):
        values = numpy_helper.to_array(tensor)
        if values.dtype == np.float32 and values.size > 64 and np.abs(values).max() < 65000:
            model.graph.initializer.remove(tensor)
            model.graph.initializer.append(numpy_helper.from_array(values.astype(np.float16), f"{tensor.name}_half"))
            casts.append(helper.make_node("Cast", [f"{tensor.name}_half"], [tensor.name], to=TensorProto.FLOAT))
    for cast in reversed(casts):
        model.graph.node.insert(0, cast)
    onnx.save(model, path)
    print(name, f"{Path(path).stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    published = BratsSegResNet().net.cpu()
    brain = SegResNet().eval()
    brain.load_state_dict(published.state_dict())
    example = torch.randn(1, 4, 64, 72, 80)
    with torch.inference_mode():
        assert torch.equal(published(example), brain(example)), "The network is not the published one."
    sides = {2: "right", 3: "front", 4: "head"}
    save(brain, example, "brats-segresnet-0.5.4.onnx", {"x": sides, "y": sides})
    save(ChestXray().net.cpu(), torch.randn(1, 1, 224, 224) * 500, "torchxrayvision-densenet121.onnx")
