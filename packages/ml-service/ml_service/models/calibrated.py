"""The calibrated-model wrapper that gets pickled into published artifacts.

This class MUST live in an importable module, not in a script. `calibrate.py` is run as
`python -m ml_service.training.calibrate`, so a class defined there is pickled as
`__main__.CalibratedPredictor`, which the running service cannot resolve: the published
artifact then fails to load and the service exits at startup.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import numpy.typing as npt


@dataclass
class CalibratedPredictor:
    """Thin wrapper around a fitted base model + a 1-D calibration layer.

    Compatible with sklearn 1.3+ where ``cv='prefit'`` was removed from
    ``CalibratedClassifierCV``.  The calibration layer is fitted on the raw
    predicted probabilities of the base model rather than on features, so the
    base model itself is never refit.
    """

    base_model: Any
    calibrator: Any  # IsotonicRegression or LogisticRegression (1-D)

    def predict_proba(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        raw: npt.NDArray[np.float64] = np.asarray(
            self.base_model.predict_proba(X)[:, 1], dtype=np.float64
        )
        cal: npt.NDArray[np.float64] = np.clip(
            np.asarray(self.calibrator.predict(raw.reshape(-1, 1)), dtype=np.float64),
            0.0,
            1.0,
        )
        return np.column_stack([1.0 - cal, cal])

    def predict(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        return (self.predict_proba(X)[:, 1] >= 0.5).astype(np.float64)
