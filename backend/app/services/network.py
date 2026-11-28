"""Network (anti-money-laundering) model, trained on IBM AML by ml/src/train_aml.py.

Loaded once at startup from backend/models/network_model.joblib + network_meta.json.
If the files are missing, the engine simply runs without this layer.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import pandas as pd

from .fraud import single_thread
from .network_features import NETWORK_FEATURES

log = logging.getLogger("fintrust.network")
MODEL_DIR = Path(__file__).resolve().parents[2] / "models"


@dataclass
class NetworkModel:
    model: Any
    version: str
    threshold_review: float
    threshold_high: float


_model: Optional[NetworkModel] = None


def load() -> Optional[NetworkModel]:
    global _model
    path, meta_path = MODEL_DIR / "network_model.joblib", MODEL_DIR / "network_meta.json"
    if not path.exists():
        log.info("No network model at %s; engine runs without the network layer.", path)
        _model = None
        return None
    import joblib

    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    if meta.get("features") and meta["features"] != NETWORK_FEATURES:
        raise RuntimeError("network_model was trained on different features than the API builds; retrain it.")
    _model = NetworkModel(single_thread(joblib.load(path)), str(meta.get("version", "network-model")),
                          float(meta.get("threshold_review", 0.25)), float(meta.get("threshold_high", 0.5)))
    log.info("Loaded network model %s", _model.version)
    return _model


def loaded() -> Optional[NetworkModel]:
    return _model


def predict(feats: dict) -> Optional[float]:
    if _model is None:
        return None
    X = pd.DataFrame([[feats[f] for f in NETWORK_FEATURES]], columns=NETWORK_FEATURES)
    return float(_model.model.predict_proba(X)[0, 1])
