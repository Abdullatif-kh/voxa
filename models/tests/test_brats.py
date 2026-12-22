"""The mask must land on the tumour whichever way the scan was stored."""

import base64
import gzip

import nibabel as nib
import numpy as np
import pytest

from voxa_models.adapters.brats_segresnet import BratsSegResNet


@pytest.mark.parametrize("axes", ["RAS", "LPI", "PSL"])
def test_mask_follows_the_stored_order(tmp_path, monkeypatch, axes):
    scan = np.zeros((16, 24, 32), np.float32)
    scan[2:14, 3:20, 4:28] = 1
    scan[5, 6, 7] = 9  # the "tumour", given in right, front, head order
    image = nib.Nifti1Image(scan, np.diag([1, 1, 2, 1]))
    turn = nib.orientations.ornt_transform(nib.io_orientation(image.affine), nib.orientations.axcodes2ornt(axes))
    stored = image.as_reoriented(turn)
    nib.save(stored, tmp_path / "scan.nii.gz")
    model = object.__new__(BratsSegResNet)
    monkeypatch.setattr(model, "segment", lambda stack, variant: (stack[0] == 9).astype(np.uint8) * 3, raising=False)
    result = model.predict({role: tmp_path / "scan.nii.gz" for role in model.roles})
    mask = np.frombuffer(gzip.decompress(base64.b64decode(result.mask.data)), np.uint8).reshape(result.mask.shape, order="F")
    assert (np.argwhere(mask) == np.argwhere(stored.get_fdata() == 9)).all()
    assert mask.sum() == 3
