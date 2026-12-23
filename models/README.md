# Voxa model server

One small server that puts any imaging model behind the [Voxa Model API](../docs/engineering/03-design.md). It reads a scan from a short-lived link, runs the model, sends the result back and deletes the scan.

## Run it

```bash
pip install -r requirements.txt
VOXA_MODEL=mammoscreen VOXA_KEY=choose-a-long-key uvicorn voxa_models.server:app
```

The weights are downloaded once, on the first start. Voxa then connects from **Hospital → Models → Connect a model**.

| `VOXA_MODEL` | Reads | Answers with | Licence |
| --- | --- | --- | --- |
| [`mammoscreen`](https://huggingface.co/ianpan/mammoscreen) | Mammogram, CC and MLO | Cancer score and breast density. It does not say where. | Apache-2.0 |
| [`brats-segresnet`](https://huggingface.co/MONAI/brats_mri_segmentation) | Brain MRI: T1 with contrast, T1, T2 and FLAIR | The tumour drawn in three parts, with volumes and size | Apache-2.0 |
| [`chest-xray`](https://github.com/mlmed/torchxrayvision) | Chest X-ray taken from the front, adults | A score for each of 18 findings. 50 of 100 is the cut-off its authors chose. It does not say where. | Apache-2.0 |
| `template` | Whatever you choose | A starting point for your own model | MIT |

`brats-segresnet` learned from scans that were aligned with each other and had the skull removed. Prepare hospital scans the same way before you trust its answer.

## Add your model

1. Copy `voxa_models/adapters/template.py`.
2. Load your weights in `__init__`, and return a `Result` from `predict`.
3. Add one line to `REGISTRY` in `voxa_models/adapters/__init__.py`.

## Help Voxa recommend it

Say in your adapter what the model was made for. Voxa then puts it first for the right scans, and explains why. Both lines are optional.

```python
body = ["chest"]      # head, neck, chest, breast, abdomen, pelvis, spine or limb
max_slice_mm = 2.5    # the largest distance between slices it can read
```

[Choosing a model](../docs/engineering/06-models.md) has the rules.

## Other ways to run it

- **Docker**: the two commands are at the top of [`Dockerfile`](Dockerfile).
- **Modal**, a GPU that stops by itself: the three commands are at the top of [`modal_app.py`](modal_app.py).

## Make the browser files

The brain and chest models also run inside the browser, with no server. This makes their files again in `public/models`:

```
pip install onnx
python export_browser.py
```

## Test it

```bash
python -m pytest
```
