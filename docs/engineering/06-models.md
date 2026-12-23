# 6. Choosing a model

A hospital may connect five models, and the doctor in front of the screen should not have to know which one is right. Voxa puts one of them first, marks it **Recommended** and says why in one line. The doctor can always choose another.

The names are in sight, and one press chooses. What a model is best for, what it needs and why it was recommended appear when the mouse rests on its name, or after a press on a touch screen.

## The rules, in order

The rules are in [`src/lib/recommend.ts`](../../src/lib/recommend.ts). They are written rules, not another model, so the same scan always gets the same answer and a doctor can check it.

| | Question | If the answer is no |
|---|---|---|
| 1 | Does the model read this kind of exam? | It is not in the list |
| 2 | Are all the series it needs here? | It cannot be chosen. The list says which series is missing |
| 3 | Was it made for this part of the body? | It cannot be chosen. The list says what it was made for |
| 4 | Are the slices close enough together? | It can be chosen, with a warning, and is never recommended |
| 5 | Do this hospital's doctors agree with it? | Below half, it is never recommended |

Among the models that pass, the one with the higher agreement comes first. Agreement counts only after **10 answers**, because fewer say nothing. That number is our own choice, not a medical standard.

A model with several versions is recommended in the version its maker lists first.

## Why these rules

- **What the model was made for comes first.** The ECLAIR guidelines, written by radiologists for people who buy imaging AI, start with the intended use, the people it was tested on and the way the scan was taken [1].
- **The hospital's own results count.** A good result somewhere else does not promise the same here. The ACR and SIIM ask each site to test a model on its own scans before use, and to keep watching it afterwards [2].
- **Slice distance is checked** because small findings disappear between thick slices. A model that learned from thin slices should not be trusted on thick ones without a warning.
- **The doctor confirms the exam.** Voxa reads the part of the body from the words in the DICOM file, but those words are not reliable: one study found that the body part was wrong in 15% of the files [3]. So the exam can be changed on the same screen.

## Where a model runs

| | In the browser | On a server |
|---|---|---|
| Good for | Light models: BraTS SegResNet (9 MB), TorchXRayVision (14 MB) | Heavy models, and the hospital's own |
| Who pays | Nobody. The doctor's computer does the work | The hospital, or whoever hosts it |
| Where the scan goes | To no model server | To the server, through a link that stops after 30 minutes |
| Limits | The brain model needs a computer, and the page has to stay open | A server has to be running |

[`models/export_browser.py`](../../models/export_browser.py) turns the two models into ONNX files. [`reader.worker.ts`](../../src/client/reader.worker.ts) runs them, and [`reading.ts`](../../src/lib/reading.ts) prepares the scan the way the Python adapters do. The page sends only the answer to Voxa, which checks its shape like any other answer. Voxa accepts it only from the doctor of that scan, once, and only for a model that has no server.

On our laptop a chest X-ray took 2 to 3 seconds, and a brain MRI 19 to 26 seconds. Other computers will differ.

## What a model says about itself

The server answers `/v1/health` with two optional facts. A model that gives none of them still works, and is recommended only when nothing more specific fits.

| Field | Meaning | Example |
|---|---|---|
| `body` | The parts of the body it was made for | `["chest"]` |
| `max_slice_mm` | The largest distance between slices it can read | `2.5` |

## Open models we looked at

All of these can be downloaded and used on your own server. The numbers are what their makers reported on their own test scans. We did not repeat those tests.

| Model | Reads | Reported result | Licence | In Voxa |
|---|---|---|---|---|
| [BraTS SegResNet](https://huggingface.co/MONAI/brats_mri_segmentation) | Brain MRI, four aligned series, glioma | Dice 0.90 whole tumour, 0.86 core, 0.79 bright part | Apache-2.0 | Ready, in the browser |
| [Mammoscreen](https://huggingface.co/ianpan/mammoscreen) | Mammogram, CC and MLO | AUC 0.945 | Apache-2.0 | Ready, needs a server |
| [MONAI lung nodule detection](https://huggingface.co/MONAI/lung_nodule_ct_detection) | Chest CT, 1.25 mm slices | mAP 0.852 | Apache-2.0 | Needs an adapter |
| [TotalSegmentator](https://github.com/wasserth/TotalSegmentator) | CT and MRI, names the organs. It finds no disease | See its paper | Apache-2.0, some parts need a paid licence | Needs an adapter |
| [SPINEPS](https://github.com/Hendrik-code/spineps) | Spine MRI, side view, T2 | See its paper | Apache-2.0 | Needs an adapter |
| [TorchXRayVision](https://github.com/mlmed/torchxrayvision) | Chest X-ray, 18 findings | Different for each finding | Apache-2.0 | Ready, in the browser, chest from the front |

None of them is cleared as a medical device through this project. A hospital that wants to use one for real decisions has to follow the rules of its own country.

## Sources

1. Omoumi P. and others. *To buy or not to buy: evaluating commercial AI solutions in radiology (the ECLAIR guidelines).* European Radiology, 2021. [Read it](https://pmc.ncbi.nlm.nih.gov/articles/PMC8128726/)
2. American College of Radiology and Society for Imaging Informatics in Medicine. The ACR–SIIM practice parameter for imaging AI, 2026.
3. Gueld M. O. and others. *Quality of DICOM header information for image categorization.* SPIE Medical Imaging, 2002.
