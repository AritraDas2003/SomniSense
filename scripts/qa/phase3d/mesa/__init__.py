"""
Phase 3D-C MESA Sleep Confirmatory Evaluation Preparation Pipeline (Research-Only).

Zero modifications to production `ai-service/`, `backend/`, `frontend/`, `simulator-worker/`,
frozen Model C v1.0.0 artifacts, or the read-only `SomniSense` prototype.
"""

from __future__ import annotations

import sys
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parents[4]
AI_SERVICE_DIR = WORKSPACE_ROOT / "ai-service"
PROTOTYPE_ROOT = WORKSPACE_ROOT.parent / "SomniSense"

if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))
if str(WORKSPACE_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKSPACE_ROOT))

MESA_PIPELINE_VERSION = "phase3d_c_mesa_pipeline:1.0.0"
