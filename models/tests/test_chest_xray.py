import numpy as np

from voxa_models.adapters.chest_xray import SIZE, ChestXray, prepare


def test_picture_is_cut_to_the_middle_square_and_scaled():
    image = np.zeros((300, 500), np.float32)
    image[:, 100:400] = 255  # the middle square is white, both sides are black
    small = prepare(image)
    assert small.shape == (SIZE, SIZE)
    assert small[SIZE // 2, SIZE // 2] == 1024
    assert small.min() > 1000


def test_scale_goes_from_minus_1024_to_1024():
    assert prepare(np.zeros((224, 224), np.float32)).max() == -1024


def test_it_reads_the_chest_only():
    assert ChestXray.task == "xray" and ChestXray.body == ["chest"] and ChestXray.required == ["i1"]
