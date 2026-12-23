"""One adapter per model. To add yours, copy template.py and register it here."""

from importlib import import_module

from .base import Adapter

REGISTRY = {
    "brats-segresnet": "brats_segresnet:BratsSegResNet",
    "mammoscreen": "mammoscreen:Mammoscreen",
    "chest-xray": "chest_xray:ChestXray",
    "template": "template:Template",
}


def load(name: str) -> Adapter:
    if name not in REGISTRY:
        raise SystemExit(f"Unknown model '{name}'. Choose one of: {', '.join(REGISTRY)}")
    module, cls = REGISTRY[name].split(":")
    return getattr(import_module(f".{module}", __package__), cls)()
