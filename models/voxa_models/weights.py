import os
import urllib.request
from hashlib import sha256
from pathlib import Path

CACHE = Path(os.environ.get("VOXA_WEIGHTS", Path.home() / ".cache" / "voxa"))


def fetch(url: str) -> Path:
    """Download a weight file once and keep it."""
    target = CACHE / f"{sha256(url.encode()).hexdigest()[:12]}-{url.rsplit('/', 1)[-1]}"
    if not target.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(".part")
        urllib.request.urlretrieve(url, partial)
        partial.rename(target)
    return target
